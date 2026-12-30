import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Température — BTV Admin" };
export const dynamic = "force-dynamic";

// Température BTV (Katy, 2026-12-29) : présents même sans poster,
// posts likés/vus, vidéos regardées, navigation agrégée.
// Chiffres seulement, aucun parcours individuel. Équipe exclue
// par défaut (?equipe=1 pour l'inclure).
const TEAM = ["axel","barett","lenaic.idri2","sabrina45","papillon","la_bosse","zara","bribri"];

function since(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString();
}
function top(map: Map<string, number>, n = 10) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

type Profile = {
  id: string; username: string | null; created_at: string;
  last_seen_at: string | null;
  last_seen_phone_at?: string | null; last_seen_web_at?: string | null;
};
type AnalyticsEvent = {
  user_id: string | null; event_type: string; screen: string | null;
  city_id: string | null; publication_id: string | null;
  watched_seconds: number | null; created_at: string; platform?: string | null;
};
type Publication = {
  id: string; text: string | null; type: string | null;
  city: { name: string } | null;
};

function Card({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4">
      <h2 className="mb-3 text-lg font-extrabold text-yellow-300">{title}</h2>
      {rows.length === 0 ? <p className="text-neutral-200">Pas encore de données.</p> :
        <ul className="flex flex-col gap-1 text-neutral-100">
          {rows.map(([label, n]) => <li key={label} className="flex justify-between gap-3"><span>{label}</span><b className="text-yellow-300">{n}</b></li>)}
        </ul>}
    </section>
  );
}

export default async function TemperaturePage({
  searchParams,
}: { searchParams: Promise<{ equipe?: string }> }) {
  await requireAdmin();
  const includeTeam = (await searchParams).equipe === "1";

  // Dissocié V1 téléphone / V2 ordinateur (Katy, 2026-12-30, script 42).
  // Repli propre tant que le script 42 n'est pas lancé : tout est
  // téléphone, l'ordinateur affiche « pas encore de données ».
  let profiles: Profile[] | null = null;
  {
    const r = await db.from("profiles")
      .select("id, username, created_at, last_seen_at, last_seen_phone_at, last_seen_web_at").limit(5000);
    if (!r.error) profiles = r.data;
    else profiles = (await db.from("profiles")
      .select("id, username, created_at, last_seen_at").limit(5000)).data;
  }
  const teamIds = new Set((profiles ?? []).filter(p => TEAM.includes(p.username ?? "")).map(p => p.id));
  const keep = (id: string | null): id is string => !!id && (includeTeam || !teamIds.has(id));

  const present = (days: number) => (profiles ?? []).filter(p =>
    keep(p.id) && p.last_seen_at && p.last_seen_at >= since(days)).length;
  const presentOn = (days: number, platform: "phone" | "web") => (profiles ?? []).filter(p => {
    if (!keep(p.id)) return false;
    const at = platform === "web" ? p.last_seen_web_at
      : (p.last_seen_phone_at ?? p.last_seen_at);
    return at && at >= since(days);
  }).length;
  const nouveaux = (days: number) => (profiles ?? []).filter(p =>
    keep(p.id) && p.created_at >= since(days)).length;

  // Signaux déjà en base : réactions (likes), publications.
  const { data: reactions } = await db.from("publication_reactions")
    .select("publication_id, user_id, reaction_type, created_at")
    .gte("created_at", since(7)).limit(20000);
  const liked = new Map<string, number>();
  const activeUsers = new Set<string>();
  for (const r of reactions ?? []) {
    if (!keep(r.user_id)) continue;
    activeUsers.add(r.user_id);
    liked.set(r.publication_id, (liked.get(r.publication_id) ?? 0) + 1);
  }

  // Nouveaux signaux (script 41) : absents tant qu'il n'est pas lancé.
  let events: AnalyticsEvent[] | null = null, eventsError: unknown = null;
  {
    const r = await db.from("analytics_events")
      .select("user_id, event_type, screen, city_id, publication_id, watched_seconds, created_at, platform")
      .gte("created_at", since(30)).limit(50000);
    if (!r.error) events = r.data;
    else {
      const legacy = await db.from("analytics_events")
        .select("user_id, event_type, screen, city_id, publication_id, watched_seconds, created_at")
        .gte("created_at", since(30)).limit(50000);
      events = legacy.data; eventsError = legacy.error;
    }
  }
  const screens = new Map<string, number>(), cities = new Map<string, number>(),
        postsSeen = new Map<string, number>(), videos = new Map<string, number>();
  const presentUsers = new Set<string>();
  for (const e of events ?? []) {
    if (!keep(e.user_id)) continue;
    presentUsers.add(e.user_id);
    if (e.event_type === "screen_view" && e.screen) screens.set(e.screen, (screens.get(e.screen) ?? 0) + 1);
    if (e.event_type === "city_view" && e.city_id) cities.set(e.city_id, (cities.get(e.city_id) ?? 0) + 1);
    if (e.event_type === "post_view" && e.publication_id) postsSeen.set(e.publication_id, (postsSeen.get(e.publication_id) ?? 0) + 1);
    if (e.event_type === "video_view" && e.publication_id) videos.set(e.publication_id, (videos.get(e.publication_id) ?? 0) + 1);
  }
  const silencieux = [...presentUsers].filter(id => !activeUsers.has(id)).length;

  // Même chiffres, dissociés : sans étiquette = téléphone (avant script 42).
  const byPlatform = (platform: "phone" | "web") => {
    const screens = new Map<string, number>(), cities = new Map<string, number>(),
          postsSeen = new Map<string, number>(), videos = new Map<string, number>(),
          users = new Set<string>();
    for (const e of events ?? []) {
      if ((e.platform ?? "phone") !== platform || !keep(e.user_id)) continue;
      users.add(e.user_id);
      if (e.event_type === "screen_view" && e.screen) screens.set(e.screen, (screens.get(e.screen) ?? 0) + 1);
      if (e.event_type === "city_view" && e.city_id) cities.set(e.city_id, (cities.get(e.city_id) ?? 0) + 1);
      if (e.event_type === "post_view" && e.publication_id) postsSeen.set(e.publication_id, (postsSeen.get(e.publication_id) ?? 0) + 1);
      if (e.event_type === "video_view" && e.publication_id) videos.set(e.publication_id, (videos.get(e.publication_id) ?? 0) + 1);
    }
    return { screens, cities, postsSeen, videos, users };
  };
  const phoneStats = byPlatform("phone"), webStats = byPlatform("web");

  const pubIds = [...new Set([...top(liked, 10), ...top(postsSeen, 10), ...top(videos, 10),
    ...top(phoneStats.postsSeen, 10), ...top(webStats.postsSeen, 10),
    ...top(phoneStats.videos, 10), ...top(webStats.videos, 10)].map(([id]) => id))];
  const { data: pubs } = pubIds.length
    ? await db.from("publications").select("id, text, type, city:cities!city_id(name)").in("id", pubIds)
    : { data: [] as Publication[] };
  const pubLabel = (id: string) => {
    const p = ((pubs ?? []) as unknown as Publication[]).find((x) => x.id === id);
    if (!p) return id.slice(0, 8);
    return `${p.city?.name ?? "?"} · ${p.type ?? "post"} · ${(p.text ?? "").slice(0, 60)}`;
  };
  const cityIds = [...new Set([...top(cities, 10), ...top(phoneStats.cities, 10), ...top(webStats.cities, 10)].map(([id]) => id))];
  const { data: cityRows } = cityIds.length
    ? await db.from("cities").select("id, name").in("id", cityIds)
    : { data: [] as { id: string; name: string }[] };
  const cityLabel = (id: string) => (cityRows ?? []).find((c) => c.id === id)?.name ?? id.slice(0, 8);

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <h1 className="mb-2 text-2xl font-extrabold text-yellow-300">🌡️ Température</h1>
      <p className="mb-6 text-base font-medium text-neutral-200">
        Présents même sans poster, ce qui plaît, vidéos regardées, navigation.
        {includeTeam ? " Équipe incluse." : " Équipe exclue."}{" "}
        <a className="text-yellow-300 underline" href={includeTeam ? "/temperature" : "/temperature?equipe=1"}>
          {includeTeam ? "Exclure l'équipe" : "Inclure l'équipe"}
        </a>
      </p>
      {eventsError != null && <p className="mb-6 rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4 text-neutral-100">
        Navigation et vidéos : en attente du script base 41 et de la mise à jour de l&apos;application.
        Les likes ci-dessous viennent déjà de la base actuelle.
      </p>}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Présents 24 h", present(1)], ["Présents 7 jours", present(7)],
          ["Présents 30 jours", present(30)], ["Nouveaux 7 jours", nouveaux(7)],
          ["Actifs (likes) 7 jours", activeUsers.size],
          ["Silencieux présents 30 jours", silencieux]].map(([label, n]) => (
          <div key={label as string} className="rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4">
            <div className="text-3xl font-extrabold text-yellow-300">{n as number}</div>
            <div className="text-sm font-bold text-neutral-100">{label as string}</div>
          </div>))}
      </div>
      {([["📱 V1 téléphone", "phone", phoneStats], ["💻 V2 ordinateur", "web", webStats]] as const).map(([label, platform, st]) => (
        <section key={platform} className="mb-6">
          <h2 className="mb-3 text-xl font-extrabold text-yellow-300">{label}</h2>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[["Présents 24 h", presentOn(1, platform)], ["Présents 7 jours", presentOn(7, platform)],
              ["Présents 30 jours", presentOn(30, platform)], ["Vus en navigation 30 jours", st.users.size]].map(([l, n]) => (
              <div key={l as string} className="rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4">
                <div className="text-3xl font-extrabold text-yellow-300">{n as number}</div>
                <div className="text-sm font-bold text-neutral-100">{l as string}</div>
              </div>))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="👀 Posts les plus vus (30 jours)" rows={top(st.postsSeen).map(([id, n]) => [pubLabel(id), n])} />
            <Card title="🎬 Vidéos les plus regardées (30 jours)" rows={top(st.videos).map(([id, n]) => [pubLabel(id), n])} />
            <Card title="🧭 Écrans les plus vus" rows={top(st.screens)} />
            <Card title="🏙️ Villes les plus consultées" rows={top(st.cities).map(([id, n]) => [cityLabel(id), n])} />
          </div>
        </section>
      ))}
      <p className="mb-3 text-base font-medium text-neutral-200">
        Likes ci-dessous : communs téléphone et ordinateur, la base ne dit pas d&apos;où vient un like.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="❤️ Posts les plus likés (7 jours)" rows={top(liked).map(([id, n]) => [pubLabel(id), n])} />
        <Card title="👀 Posts les plus vus (30 jours)" rows={top(postsSeen).map(([id, n]) => [pubLabel(id), n])} />
        <Card title="🎬 Vidéos les plus regardées (30 jours)" rows={top(videos).map(([id, n]) => [pubLabel(id), n])} />
        <Card title="🧭 Écrans les plus vus" rows={top(screens)} />
        <Card title="🏙️ Villes les plus consultées" rows={top(cities).map(([id, n]) => [cityLabel(id), n])} />
      </div>
    </main>
  );
}
