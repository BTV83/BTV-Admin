import "server-only";
import { db } from "./db";

/**
 * Contenus masqués déjà « vus / classés » (Katy, 30/12/2026) : ils
 * restent masqués mais ne comptent plus dans le compteur du tableau
 * de bord. La trace vit au journal d'audit (action
 * `<type>.acknowledge_hidden`), valable seulement si elle est
 * postérieure au masquage actuel : un contenu restauré puis re-masqué
 * réapparaît dans le compteur.
 */
export async function acknowledgedHiddenIds(
  targetType: "publication" | "comment",
  rows: { id: string; hidden_at: string | null }[],
): Promise<Set<string>> {
  const hidden = rows.filter((r) => r.hidden_at);
  if (hidden.length === 0) return new Set();
  const { data } = await db
    .from("admin_audit_log")
    .select("target_id, created_at")
    .eq("action", `${targetType}.acknowledge_hidden`)
    .in("target_id", hidden.map((r) => r.id));
  const acked = new Set<string>();
  for (const row of hidden) {
    const seen = (data ?? []).some(
      (a) => a.target_id === row.id && a.created_at > (row.hidden_at as string),
    );
    if (seen) acked.add(row.id);
  }
  return acked;
}
