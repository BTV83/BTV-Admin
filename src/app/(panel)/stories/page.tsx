import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { when } from "@/lib/format";
import { sanitizeSearch } from "@/lib/search";
import { fetchProfiles } from "@/lib/profiles";
import { SearchBar } from "@/components/SearchBar";
import { ActionForm } from "@/components/ActionForm";
import { deleteStory } from "@/actions/content";

export const metadata = { title: "Stories — BTV Admin" };

export default async function StoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin("moderate");
  const q = sanitizeSearch((await searchParams).q);

  let query = db
    .from("stories")
    .select("id, user_id, media_url, media_type, caption, created_at, expires_at, city:cities!city_id(name)")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(100);
  if (q) query = query.ilike("caption", `%${q}%`);

  type Row = { id: string; user_id: string; media_url: string; media_type: string; caption: string | null; created_at: string; expires_at: string; city: { name: string } | null };
  const { data, error } = await query.returns<Row[]>();
  const authors = await fetchProfiles((data ?? []).map((s) => s.user_id));

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <h1 className="mb-2 text-2xl font-semibold">Stories en cours</h1>
      <p className="mb-6 text-sm text-neutral-300">
        Stories non expirées. Supprimer une story illicite la fait disparaître
        tout de suite pour tout le monde.
      </p>
      <SearchBar placeholder="Rechercher dans les légendes…" defaultValue={q} />
      {error && <p className="text-sm text-red-300">{error.message}</p>}
      {!error && (data?.length ?? 0) === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-300">
          Aucune story en cours.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {data?.map((s) => (
            <article key={s.id} className="rounded-xl border border-neutral-200 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-neutral-300">
                {authors[s.user_id] ? (
                  <Link href={`/users/${s.user_id}`} className="font-medium hover:underline">
                    @{authors[s.user_id]!.username}
                  </Link>
                ) : <span>auteur inconnu</span>}
                <span>· {when(s.created_at)}</span>
                {s.city && <span>· {s.city.name}</span>}
                <span>· {s.media_type === "video" ? "Vidéo" : "Photo"}</span>
              </div>
              {s.caption && <p className="mb-3 whitespace-pre-wrap text-sm">{s.caption}</p>}
              {s.media_type !== "video" && s.media_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.media_url} alt="" className="mb-3 max-h-64 rounded-lg object-cover" />
              )}
              <ActionForm action={deleteStory} label="Supprimer la story"
                fields={{ storyId: s.id }} optionalReason confirmField={{ name: "confirmation", placeholder: "Tape SUPPRIMER pour confirmer" }} danger />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
