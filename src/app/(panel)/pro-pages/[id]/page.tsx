import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { when } from "@/lib/format";
import { fetchProfiles } from "@/lib/profiles";
import { ActionForm } from "@/components/ActionForm";
import { deleteProPage, setProPagePublished } from "@/actions/proPages";
import { isRecent } from "@/lib/recent";

export const metadata = { title: "Page pro — BTV Admin" };

export default async function ProPageDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin("moderate");
  const { id } = await params;

  const { data: page } = await db
    .from("pro_pages")
    .select("*, city:cities!city_id(name)")
    .eq("id", id)
    .maybeSingle();
  if (!page) notFound();

  const [owners, followers, reviews, posts] = await Promise.all([
    fetchProfiles([page.owner_id]),
    db.from("pro_page_follows").select("*", { count: "exact", head: true }).eq("pro_page_id", id),
    db.from("pro_page_reviews").select("*", { count: "exact", head: true }).eq("pro_page_id", id),
    db.from("publications")
      .select("id, text, created_at, hidden_at")
      .eq("pro_page_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const owner = owners[page.owner_id];
  const isNew = isRecent(page.created_at);

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <Link href="/pro-pages" className="text-sm text-neutral-500 hover:underline">‹ Pages pro</Link>
      <h1 className="mb-2 mt-3 text-2xl font-semibold">{page.name}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-neutral-500">
        {page.trade && <span>{page.trade}</span>}
        {page.city && <span>· {page.city.name}</span>}
        <span>· créée {when(page.created_at)}</span>
        <span className={`rounded px-1.5 py-0.5 text-xs text-white ${page.is_published ? "bg-green-700" : "bg-neutral-900"}`}>
          {page.is_published ? "Publiée" : "Dépubliée (stoppée)"}
        </span>
        {isNew && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">🆕 Nouvelle à contrôler</span>}
      </div>

      {page.cover_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={page.cover_url} alt="" className="mb-6 max-h-72 w-full rounded-xl object-cover" />
      )}
      {page.description && <p className="mb-6 whitespace-pre-wrap text-sm">{page.description}</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 p-4">
          <div className="text-sm text-neutral-500">Propriétaire</div>
          {owner ? (
            <Link href={`/users/${page.owner_id}`} className="font-semibold hover:underline">@{owner.username}</Link>
          ) : <div className="font-semibold">inconnu</div>}
        </div>
        <div className="rounded-xl border border-neutral-200 p-4">
          <div className="text-sm text-neutral-500">Abonnés</div>
          <div className="text-xl font-semibold">{followers.count ?? "—"}</div>
        </div>
        <div className="rounded-xl border border-neutral-200 p-4">
          <div className="text-sm text-neutral-500">Avis</div>
          <div className="text-xl font-semibold">{reviews.count ?? "—"}</div>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Contrôle</h2>
      <div className="mb-8 flex flex-wrap gap-2">
        {page.is_published ? (
          <ActionForm action={setProPagePublished} label="Stopper (dépublier)"
            fields={{ proPageId: page.id, published: "0" }} requiresReason danger />
        ) : (
          <ActionForm action={setProPagePublished} label="Republier"
            fields={{ proPageId: page.id, published: "1" }} />
        )}
        <ActionForm action={deleteProPage} label="Supprimer définitivement"
          fields={{ proPageId: page.id }} requiresReason danger />
      </div>

      <h2 className="mb-3 text-lg font-semibold">Publications de la page</h2>
      {(posts.data?.length ?? 0) === 0 ? (
        <p className="text-sm text-neutral-500">Aucune publication liée pour le moment.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {posts.data?.map((p) => (
            <article key={p.id} className="rounded-xl border border-neutral-200 p-4">
              <div className="mb-1 text-xs text-neutral-500">
                {when(p.created_at)}{p.hidden_at ? " · masqué" : ""}
              </div>
              <p className="whitespace-pre-wrap text-sm">{p.text || "(photo / vidéo)"}</p>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
