import "server-only";
import { db } from "./db";

/**
 * Alerte automatique à l'auteur quand un post non conforme est écarté
 * (masqué) — demande Katy du 30/12/2026, texte exact validé par Katy
 * le 30/12/2026, envoi en MP interne BTV (pas de mail).
 * Expéditeur : compte équipe (MODERATION_SENDER_USERNAME, défaut
 * « papillon », compte de Katy).
 */
export const MODERATION_ALERT_TEXT =
  "Bonjour, votre publication a été retirée car elle ne respecte pas les règles de Balance ta ville. Merci de ne pas la republier. Tout manquement futur qui enfreindrait les règles vous bannira du site. L'équipe de Balance ta ville.";

export async function alertAuthorContentHidden(args: {
  authorId: string;
  targetType: "publication" | "comment";
  targetId: string;
}): Promise<"sent_mp" | "skipped_self" | "failed"> {
  try {
    const senderUsername = process.env.MODERATION_SENDER_USERNAME ?? "papillon";
    const { data: sender } = await db
      .from("profiles")
      .select("id")
      .eq("username", senderUsername)
      .maybeSingle();
    if (!sender) return "failed";
    if (sender.id === args.authorId) return "skipped_self";

    const [userA, userB] =
      sender.id < args.authorId
        ? [sender.id, args.authorId]
        : [args.authorId, sender.id];

    let { data: conversation } = await db
      .from("conversations")
      .select("id")
      .eq("user_a", userA)
      .eq("user_b", userB)
      .maybeSingle();
    if (!conversation) {
      const inserted = await db
        .from("conversations")
        .insert({ user_a: userA, user_b: userB })
        .select("id")
        .single();
      if (inserted.error) return "failed";
      conversation = inserted.data;
    }

    const { error } = await db.from("messages").insert({
      conversation_id: conversation.id,
      sender_id: sender.id,
      body: MODERATION_ALERT_TEXT,
    });
    return error ? "failed" : "sent_mp";
  } catch {
    return "failed";
  }
}
