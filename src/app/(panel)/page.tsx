import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/types";
import { sevenDaysAgoIso } from "@/lib/recent";
import { acknowledgedHiddenIds } from "@/lib/hiddenAck";

export const metadata = { title: "Tableau de bord — BTV Admin" };

export default async function DashboardPage() {
  const { admin } = await requireAdmin();

  // head + exact count returns only the number, never the rows.
  const sevenDaysAgo = sevenDaysAgoIso();
  const [pending, users, publications, hidden, proPages, newProPages] = await Promise.all([
    db.from("reports").select("*", { count: "exact", head: true }).eq("status", "pending"),
    db.from("profiles").select("*", { count: "exact", head: true }),
    db.from("publications").select("*", { count: "exact", head: true }).is("hidden_at", null),
    db.from("publications").select("id, hidden_at").not("hidden_at", "is", null),
    db.from("pro_pages").select("*", { count: "exact", head: true }),
    // Nouvelles pages pro à contrôler (Katy, 18/12/2026).
    db.from("pro_pages").select("*", { count: "exact", head: true }).gte("created_at", sevenDaysAgo),
  ]);

  // « Vu / classer » (Katy 30/12/2026) : masqués déjà vus, hors compteur.
  const ackedHidden = await acknowledgedHiddenIds("publication", hidden.data ?? []);
  const hiddenToSee = (hidden.data ?? []).filter((r) => !ackedHidden.has(r.id)).length;

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <h1 className="mb-8 text-2xl font-semibold">Tableau de bord</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Signalements en attente"
          value={pending.count}
          href={can(admin.role, "moderate") ? "/moderation" : undefined}
        />
        <Stat
          label="Utilisateurs"
          value={users.count}
          href={can(admin.role, "manage_users") ? "/users" : undefined}
        />
        <Stat
          label="Publications visibles"
          value={publications.count}
          href={can(admin.role, "moderate") ? "/content" : undefined}
        />
        <Stat
          label="Contenus masqués"
          value={hiddenToSee}
          href={can(admin.role, "moderate") ? "/content?hidden=1" : undefined}
        />
        <Stat
          label="Pages pro"
          value={proPages.count}
          href={can(admin.role, "moderate") ? "/pro-pages" : undefined}
        />
        <Stat
          label="🆕 Nouvelles pages pro (7 jours) à contrôler"
          value={newProPages.count}
          href={can(admin.role, "moderate") ? "/pro-pages?filter=new" : undefined}
        />
      </div>

      {!can(admin.role, "moderate") && (
        <p className="mt-8 text-sm text-neutral-300">Votre rôle est en lecture seule.</p>
      )}
    </main>
  );
}

function Stat({
  label,
  value,
  href,
}: {
  label: string;
  value: number | null;
  href?: string;
}) {
  const body = (
    <>
      <div className="text-3xl font-semibold tabular-nums">{value ?? "—"}</div>
      <div className="mt-1 text-sm text-neutral-300">{label}</div>
      {href && <div className="mt-2 text-sm font-semibold text-yellow-300">Voir →</div>}
    </>
  );

  return href ? (
    <Link
      href={href}
      className="block rounded-xl border border-yellow-400/60 p-5 transition hover:border-yellow-300 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-yellow-300"
    >
      {body}
    </Link>
  ) : (
    <div className="rounded-xl border border-neutral-200 p-5">{body}</div>
  );
}
