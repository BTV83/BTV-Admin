"use server";

// Pages pro dans le bureau de contrôle (Katy, 18/12/2026) : publication
// directe dans l'app, mais contrôle complet ici — dépublier, republier
// ou supprimer définitivement une page qui ne respecte pas la charte.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import type { ActionState } from "@/lib/types";

const input = z.object({
  proPageId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

function parse(formData: FormData) {
  return input.safeParse({
    proPageId: formData.get("proPageId"),
    reason: formData.get("reason") || undefined,
  });
}

async function loadPage(id: string) {
  const { data } = await db
    .from("pro_pages")
    .select("id, owner_id, name, trade, is_published, created_at")
    .eq("id", id)
    .maybeSingle();
  return data;
}

export async function setProPagePublished(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("moderate");
  const parsed = parse(formData);
  const published = formData.get("published") === "1";
  if (!parsed.success) return { error: "Requête invalide." };
  const { proPageId, reason } = parsed.data;
  if (!published && !reason) return { error: "Un motif est requis pour dépublier une page pro." };

  const before = await loadPage(proPageId);
  if (!before) return { error: "Page pro introuvable." };

  const { data, error } = await db
    .from("pro_pages")
    .update({ is_published: published })
    .eq("id", proPageId)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Action refusée." };

  await writeAudit({
    adminId: admin.id,
    action: published ? "pro_page.publish" : "pro_page.unpublish",
    targetType: "pro_page",
    targetId: proPageId,
    before,
    after: { is_published: published },
    reason,
  });

  revalidatePath("/pro-pages");
  return { ok: published ? "Page pro republiée." : "Page pro dépubliée : elle ne s'affiche plus dans l'app." };
}

export async function deleteProPage(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { admin } = await requireAdmin("moderate");
  const parsed = parse(formData);
  if (!parsed.success) return { error: "Requête invalide." };
  const { proPageId, reason } = parsed.data;
  if (!reason) return { error: "Un motif est requis pour supprimer une page pro." };

  const before = await loadPage(proPageId);
  if (!before) return { error: "Page pro introuvable (déjà supprimée ?)." };

  const { data, error } = await db
    .from("pro_pages")
    .delete()
    .eq("id", proPageId)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Suppression refusée." };

  await writeAudit({
    adminId: admin.id,
    action: "pro_page.delete",
    targetType: "pro_page",
    targetId: proPageId,
    before,
    after: null,
    reason,
  });

  revalidatePath("/pro-pages");
  return { ok: "Page pro supprimée définitivement." };
}
