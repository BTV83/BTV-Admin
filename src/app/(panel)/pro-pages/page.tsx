import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { when } from "@/lib/format";
import { sanitizeSearch } from "@/lib/search";
import { fetchProfiles } from "@/lib/profiles";
import { SearchBar } from "@/components/SearchBar";
import { ActionForm } from "@/components/ActionForm";
import { deleteProPage, setProPagePublished } from "@/actions/proPages";
import { isRecent, sevenDaysAgoIso } from "@/lib/recent";

export const metadata = { title: "Pages pro — BTV Admin" };

export default async function ProPagesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string }>;
}) {
  await requireAdmin("moderate");
  const sp = await searchParams;
  const q = sanitizeSearch(sp.q);
  const newOnly = sp.filter === "new";
  const sevenDaysAgo = sevenDaysAgoIso();

  let query = db
    .from("pro_pages")
    .select("id, owner_id, name, trade, description, is_published, created_at, city:cities!city_id(name)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (q) query = query.ilike("name", `%${q}%`);
  if (newOnly) query = query.gte("created_at", sevenDaysAgo);

  type Row = { id: string; owner_id: string; name: string; trade: string | null; description: string | null; is_published: boolean; created_at: string; city: { name: string } | null };
  const { data, error } = await query.returns<Row[]>();
  const owners = await fetchProfiles((data ?? []).map((p) => p.owner_id));

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <h1 className="mb-2 text-2xl font-semibold">Pages pro</h1>
      <p className="mb-6 text-base font-medium text-neutral-200">
        Publication directe dans l’application, contrôle complet ici : dépublier
        ou supprimer une page qui ne respecte pas la charte.
      </p>
      <SearchBar placeholder="Rechercher une page pro…" defaultValue={q} />
      {error && <p className="text-sm text-red-300">{error.message}</p>}
      {!error && (data?.length ?? 0) === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-300">
          Aucune page pro.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {data?.map((p) => (
            <article key={p.id} className="rounded-xl border-2 border-neutral-400 bg-neutral-900 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-200">
                <span className="text-lg font-extrabold text-yellow-300">{p.name}</span>
                {p.trade && <span>· {p.trade}</span>}
                {p.city && <span>· {p.city.name}</span>}
                <span>· {when(p.created_at)}</span>
                <span className={`rounded px-1.5 py-0.5 text-white ${p.is_published ? "bg-green-700" : "bg-neutral-900"}`}>
                  {p.is_published ? "Publiée" : "Dépubliée"}
                </span>
                {isRecent(p.created_at) && (
                  <span className="rounded bg-amber-500 px-1.5 py-0.5 font-bold text-white">🆕 Nouvelle à contrôler</span>
                )}
                {owners[p.owner_id] && (
                  <Link href={`/users/${p.owner_id}`} className="font-bold text-yellow-200 hover:underline">
                    @{owners[p.owner_id]!.username}
                  </Link>
                )}
              </div>
              {p.description && <p className="mb-3 whitespace-pre-wrap text-sm">{p.description}</p>}
              <div className="flex flex-wrap gap-2">
                <Link href={`/pro-pages/${p.id}`}
                  className="rounded-lg border-2 border-neutral-900 bg-white text-neutral-900 px-3 py-1.5 text-sm font-medium hover:bg-neutral-50">
                  Détail et contrôle
                </Link>
                {p.is_published ? (
                  <ActionForm action={setProPagePublished} label="Dépublier"
                    fields={{ proPageId: p.id, published: "0" }} requiresReason danger />
                ) : (
                  <ActionForm action={setProPagePublished} label="Republier"
                    fields={{ proPageId: p.id, published: "1" }} />
                )}
                <ActionForm action={deleteProPage} label="Supprimer définitivement"
                  fields={{ proPageId: p.id }} requiresReason danger />
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
