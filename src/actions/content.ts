"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import type { ActionState } from "@/lib/types";
import { alertAuthorContentHidden } from "@/lib/moderationAlert";

const target = z.object({
  targetType: z.enum(["publication", "comment"]),
  targetId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

function parseTarget(formData: FormData) {
  return target.safeParse({
    targetType: formData.get("targetType"),
    targetId: formData.get("targetId"),
    reason: formData.get("reason") || undefined,
  });
}

/** Both tables carry the same moderation columns. */
function tableFor(targetType: "publication" | "comment") {
  return targetType === "publication" ? "publications" : "comments";
}

function revalidateAll() {
  revalidatePath("/moderation");
  revalidatePath("/content");
  revalidatePath("/");
}

/**
 * Soft-hides content: it disappears from the app (the RLS read policies require
 * hidden_at is null) while the row and its evidence survive for review.
 */
export async function hideContent(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("moderate");
  const parsed = parseTarget(formData);
  if (!parsed.success) return { error: "Requête invalide." };

  const { targetType, targetId, reason } = parsed.data;
  if (!reason) return { error: "Un motif est requis pour masquer un contenu." };

  const table = tableFor(targetType);

  const { data: before } = await db
    .from(table)
    .select("id, author_id, hidden_at, hidden_reason")
    .eq("id", targetId)
    .maybeSingle();

  if (!before) return { error: "Contenu introuvable (déjà supprimé ?)." };
  if (before.hidden_at) return { error: "Ce contenu est déjà masqué." };

  const hiddenAt = new Date().toISOString();
  const { error } = await db
    .from(table)
    .update({ hidden_at: hiddenAt, hidden_by: admin.id, hidden_reason: reason })
    .eq("id", targetId);

  if (error) return { error: error.message };

  // Any pending report on this target is now resolved by the same decision.
  await db
    .from("reports")
    .update({
      status: "actioned",
      reviewed_by: admin.id,
      reviewed_at: hiddenAt,
      resolution_notes: reason,
    })
    .eq("target_type", targetType)
    .eq("target_id", targetId)
    .eq("status", "pending");

  // Alerte auteur (Katy 30/12/2026) : mécanisme prêt, envoi réel
  // seulement après validation du texte exact par Katy.
  const authorAlert = before.author_id
    ? await alertAuthorContentHidden({ authorId: before.author_id, targetType, targetId })
    : "failed";

  await writeAudit({
    adminId: admin.id,
    action: `${targetType}.hide`,
    targetType,
    targetId,
    before,
    after: { hidden_at: hiddenAt, hidden_reason: reason, author_alert: authorAlert },
    reason,
  });

  revalidateAll();
  return { ok: "Contenu masqué." };
}

/** Reverses hideContent. Existing reports keep whatever status they had. */
export async function unhideContent(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("moderate");
  const parsed = parseTarget(formData);
  if (!parsed.success) return { error: "Requête invalide." };

  const { targetType, targetId, reason } = parsed.data;
  const table = tableFor(targetType);

  const { data: before } = await db
    .from(table)
    .select("id, hidden_at, hidden_reason")
    .eq("id", targetId)
    .maybeSingle();

  if (!before) return { error: "Contenu introuvable." };

  const { error } = await db
    .from(table)
    .update({ hidden_at: null, hidden_by: null, hidden_reason: null })
    .eq("id", targetId);

  if (error) return { error: error.message };

  await writeAudit({
    adminId: admin.id,
    action: `${targetType}.unhide`,
    targetType,
    targetId,
    before,
    after: { hidden_at: null },
    reason,
  });

  revalidateAll();
  return { ok: "Contenu restauré." };
}

/**
 * Suppression définitive (Katy, 18/12/2026) : pour le contenu illicite
 * qui ne doit pas seulement être masqué. Motif requis, journalisé,
 * signalements en attente clos par la même décision.
 */
export async function deleteContent(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("delete_content");
  const parsed = parseTarget(formData);
  if (!parsed.success) return { error: "Requête invalide." };
  const { targetType, targetId } = parsed.data;
  // Confirmation claire plutôt qu'un motif bloquant : Katy tape SUPPRIMER,
  // le motif reste facultatif et un motif par défaut est journalisé.
  if (String(formData.get("confirmation") ?? "").trim().toUpperCase() !== "SUPPRIMER") {
    return { error: "Pour confirmer, tape SUPPRIMER dans la case de confirmation." };
  }
  const reason = parsed.data.reason || "Suppression définitive par la superadmin";

  const table = tableFor(targetType);
  const { data: before } = await db
    .from(table)
    .select("id, author_id, text, hidden_at")
    .eq("id", targetId)
    .maybeSingle();
  if (!before) return { error: "Contenu introuvable (déjà supprimé ?)." };

  const { data: deleted, error } = await db
    .from(table)
    .delete()
    .eq("id", targetId)
    .select("id");
  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) return { error: "Suppression refusée." };

  await db
    .from("reports")
    .update({
      status: "actioned",
      reviewed_by: admin.id,
      reviewed_at: new Date().toISOString(),
      resolution_notes: reason,
    })
    .eq("target_type", targetType)
    .eq("target_id", targetId)
    .eq("status", "pending");

  // Alerte MP auteur, sauf si déjà masqué avant (alerte déjà partie).
  const authorAlert =
    !before.hidden_at && before.author_id
      ? await alertAuthorContentHidden({ authorId: before.author_id, targetType, targetId })
      : "skipped_self";

  await writeAudit({
    adminId: admin.id,
    action: `${targetType}.delete`,
    targetType,
    targetId,
    before,
    after: { author_alert: authorAlert },
    reason,
  });

  revalidateAll();
  return { ok: "Contenu supprimé définitivement." };
}

/** Supprimer une story illicite (les stories n'ont pas de masquage). */
export async function deleteStory(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("delete_content");
  const parsed = z
    .object({ storyId: z.string().uuid(), reason: z.string().trim().max(500).optional() })
    .safeParse({ storyId: formData.get("storyId"), reason: formData.get("reason") || undefined });
  if (!parsed.success) return { error: "Requête invalide." };
  const { storyId } = parsed.data;
  if (String(formData.get("confirmation") ?? "").trim().toUpperCase() !== "SUPPRIMER") {
    return { error: "Pour confirmer, tape SUPPRIMER dans la case de confirmation." };
  }
  const reason = parsed.data.reason || "Suppression définitive par la superadmin";

  const { data: before } = await db
    .from("stories")
    .select("id, user_id, caption, media_type, created_at, expires_at")
    .eq("id", storyId)
    .maybeSingle();
  if (!before) return { error: "Story introuvable (déjà supprimée ou expirée ?)." };

  const { data: deleted, error } = await db
    .from("stories")
    .delete()
    .eq("id", storyId)
    .select("id");
  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) return { error: "Suppression refusée." };

  await writeAudit({
    adminId: admin.id,
    action: "story.delete",
    targetType: "story",
    targetId: storyId,
    before,
    after: null,
    reason,
  });

  revalidatePath("/stories");
  revalidatePath("/");
  return { ok: "Story supprimée." };
}

/**
 * « Vu / classer » (Katy, 30/12/2026) : le contenu masqué a été vu,
 * on le laisse masqué sans le restaurer ni le supprimer, et il sort
 * du compteur « Contenus masqués » du tableau de bord. Trace au
 * journal d'audit uniquement, aucune modification du contenu.
 */
export async function acknowledgeHiddenContent(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("moderate");
  const parsed = parseTarget(formData);
  if (!parsed.success) return { error: "Requête invalide." };
  const { targetType, targetId } = parsed.data;
  const table = tableFor(targetType);

  const { data: before } = await db
    .from(table)
    .select("id, hidden_at")
    .eq("id", targetId)
    .maybeSingle();
  if (!before) return { error: "Contenu introuvable." };
  if (!before.hidden_at) return { error: "Ce contenu n'est pas masqué." };

  await writeAudit({
    adminId: admin.id,
    action: `${targetType}.acknowledge_hidden`,
    targetType,
    targetId,
    before: { hidden_at: before.hidden_at },
    after: { acknowledged: true },
    reason: "Vu et classé, laissé masqué",
  });

  revalidateAll();
  return { ok: "Vu et classé : laissé masqué, compteur retiré." };
}
