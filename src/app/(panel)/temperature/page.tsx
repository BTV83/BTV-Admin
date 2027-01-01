import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AnimatedKpis, BarCard, HoursChart, TemperatureGauge } from "./TemperatureCharts";

export const metadata = { title: "Température — BTV Admin" };
export const dynamic = "force-dynamic";

// Température BTV (Katy, 2026-12-29) : présents même sans poster,
// posts likés/vus, vidéos regardées, navigation agrégée.
// Chiffres seulement, aucun parcours individuel. Équipe exclue
// par défaut (?equipe=1 pour l'inclure).
// Équipe + famille/automatisation : sinon Axel, lenaic. et mel
// gonflent les réactions « habitants » et faussent tous les %.
const TEAM = ["Axel","axel","barett","lenaic.idri2","lenaic.","sabrina45","papillon",
  "la_bosse","zara","bribri","balancetapub","mel","manon","melvinpingouin"];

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

function sumMap(map: Map<string, number>) {
  return [...map.values()].reduce((sum, n) => sum + n, 0);
}
const TYPE_LABELS: Record<string, string> = {
  info: "📰 Info / actualité",
  anomaly: "🚧 Anomalies",
  video: "🎬 Vidéos",
  photo: "📷 Photos",
  question: "❓ Questions / quiz",
  pro: "🛍️ Pages pro",
  initiative: "💡 Initiatives",
};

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
  // Pagination complète : sans elle, Supabase plafonne à 1 000 lignes
  // et les % des graphiques seraient faux.
  const reactions: { publication_id: string; user_id: string; reaction_type: string; created_at: string }[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await db.from("publication_reactions")
      .select("publication_id, user_id, reaction_type, created_at")
      .gte("created_at", since(7)).order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error || !data?.length) break;
    reactions.push(...data);
    if (data.length < 1000) break;
  }
  const liked = new Map<string, number>();
  const activeUsers = new Set<string>();
  for (const r of reactions) {
    if (!keep(r.user_id)) continue;
    activeUsers.add(r.user_id);
    liked.set(r.publication_id, (liked.get(r.publication_id) ?? 0) + 1);
  }

  // Nouveaux signaux (script 41) : absents tant qu'il n'est pas lancé.
  let events: AnalyticsEvent[] | null = null, eventsError: unknown = null;
  {
    const collected: AnalyticsEvent[] = [];
    let withPlatform = true;
    for (let from = 0; from < 50000; from += 1000) {
      const query = withPlatform
        ? db.from("analytics_events")
            .select("user_id, event_type, screen, city_id, publication_id, watched_seconds, created_at, platform")
        : db.from("analytics_events")
            .select("user_id, event_type, screen, city_id, publication_id, watched_seconds, created_at");
      const r = await query.gte("created_at", since(30))
        .order("created_at", { ascending: false }).range(from, from + 999);
      if (r.error) {
        if (withPlatform && from === 0) { withPlatform = false; from -= 1000; continue; }
        eventsError = r.error;
        break;
      }
      if (!r.data?.length) break;
      collected.push(...(r.data as AnalyticsEvent[]));
      if (r.data.length < 1000) break;
    }
    events = collected;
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

  // Graphiques animés de la démo validée, sur vrais chiffres seulement.
  const totalHabitants = (profiles ?? []).filter((profile) => keep(profile.id)).length;
  const present7 = present(7);
  const gaugePercent = totalHabitants > 0 ? (present7 / totalHabitants) * 100 : 0;
  const gaugeLabel = gaugePercent < 10 ? "Ça démarre doucement, Katy"
    : gaugePercent < 30 ? "Ça chauffe doucement, Katy 🔥"
    : gaugePercent < 60 ? "Ça chauffe bien, Katy 🔥🔥"
    : "C'est bouillant, Katy 🔥🔥🔥";

  // Genres qui plaisent : type des posts ayant reçu une réaction (7 jours).
  const likedIds = [...liked.keys()];
  const typeByPub = new Map<string, string>();
  for (let from = 0; from < likedIds.length; from += 200) {
    const { data } = await db.from("publications").select("id, type")
      .in("id", likedIds.slice(from, from + 200));
    for (const row of data ?? []) typeByPub.set(row.id, row.type ?? "autre");
  }
  const genres = new Map<string, number>();
  for (const [id, n] of liked) {
    const type = typeByPub.get(id) ?? "autre";
    const label = TYPE_LABELS[type] ?? `📌 ${type}`;
    genres.set(label, (genres.get(label) ?? 0) + n);
  }

  // Heures de visite : événements réels, tranches de 2 heures, Paris.
  const hourFormat = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23",
  });
  const hourBuckets = Array.from({ length: 12 }, (_, i) => ({
    label: `${i * 2}h`, value: 0,
  }));
  let hourTotal = 0;
  for (const e of events ?? []) {
    if (!keep(e.user_id)) continue;
    const hour = Number(hourFormat.format(new Date(e.created_at)).replace(/[^0-9]/g, ""));
    if (Number.isFinite(hour)) {
      hourBuckets[Math.floor((hour % 24) / 2)].value += 1;
      hourTotal += 1;
    }
  }
  const phoneEvents = (events ?? []).filter((e) => keep(e.user_id) && (e.platform ?? "phone") === "phone").length;
  const webEvents = (events ?? []).filter((e) => keep(e.user_id) && e.platform === "web").length;
  const barRows = (map: Map<string, number>, label: (id: string) => string = (id) => id) =>
    top(map).map(([id, n]) => ({ label: label(id), value: n }));

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <h1 className="mb-2 text-2xl font-extrabold text-yellow-300">🌡️ Température</h1>
      <p className="mb-6 text-base font-medium text-neutral-200">
        Présents même sans poster, ce qui plaît, vidéos regardées, navigation.
        {includeTeam ? " Équipe et famille incluses." : " Équipe et famille exclues, habitants seulement."}{" "}
        <a className="text-yellow-300 underline" href={includeTeam ? "/temperature" : "/temperature?equipe=1"}>
          {includeTeam ? "Habitants seulement" : "Inclure équipe et famille"}
        </a>
      </p>
      {eventsError != null && <p className="mb-6 rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4 text-neutral-100">
        Navigation et vidéos : en attente du script base 41 et de la mise à jour de l&apos;application.
        Les likes ci-dessous viennent déjà de la base actuelle.
      </p>}
      <TemperatureGauge percent={gaugePercent} present={present7} total={totalHabitants} label={gaugeLabel} />
      <AnimatedKpis items={[
        { label: "Présents 24 h", value: present(1) },
        { label: "Présents 7 jours", value: present7 },
        { label: "Présents 30 jours", value: present(30) },
        { label: "Nouveaux 7 jours", value: nouveaux(7) },
        { label: "Actifs (réactions) 7 jours", value: activeUsers.size },
        { label: "Silencieux présents 30 jours", value: silencieux },
      ]} />
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <BarCard title="❤️ Ce qu'ils aiment (réactions, 7 jours)" rows={barRows(genres)}
          total={sumMap(liked)} unit="réactions" color="bg-red-500" />
        <BarCard title="👀 Actifs ou silencieux" rows={[
            { label: "✍️ Actifs (réactions, 7 jours)", value: activeUsers.size },
            { label: "🤫 Silencieux présents (30 jours)", value: silencieux },
          ]} unit="habitants" color="bg-orange-500" />
        <BarCard title="📱💻 Téléphone ou ordinateur (visites, 30 jours)" rows={[
            { label: "📱 V1 téléphone", value: phoneEvents },
            { label: "💻 V2 ordinateur", value: webEvents },
          ]} unit="événements" />
        <BarCard title="🧭 Écrans les plus vus (30 jours)" rows={barRows(screens)}
          total={sumMap(screens)} unit="vues" color="bg-violet-500" />
      </div>
      <HoursChart rows={hourBuckets} total={hourTotal} />
      {([["📱 V1 téléphone", "phone", phoneStats], ["💻 V2 ordinateur", "web", webStats]] as const).map(([label, platform, st]) => (
        <section key={platform} className="mb-6">
          <h2 className="mb-3 text-xl font-extrabold text-yellow-300">{label}</h2>
          <AnimatedKpis items={[
            { label: "Présents 24 h", value: presentOn(1, platform) },
            { label: "Présents 7 jours", value: presentOn(7, platform) },
            { label: "Présents 30 jours", value: presentOn(30, platform) },
            { label: "Vus en navigation 30 jours", value: st.users.size },
          ]} />
          <div className="grid gap-4 md:grid-cols-2">
            <BarCard title="👀 Posts les plus vus (30 jours)" rows={barRows(st.postsSeen, pubLabel)}
              total={sumMap(st.postsSeen)} unit="vues" />
            <BarCard title="🎬 Vidéos les plus regardées (30 jours)" rows={barRows(st.videos, pubLabel)}
              total={sumMap(st.videos)} unit="vues" color="bg-orange-500" />
            <BarCard title="🧭 Écrans les plus vus" rows={barRows(st.screens)}
              total={sumMap(st.screens)} unit="vues" color="bg-violet-500" />
            <BarCard title="🏙️ Villes les plus consultées" rows={barRows(st.cities, cityLabel)}
              total={sumMap(st.cities)} unit="visites" color="bg-green-500" />
          </div>
        </section>
      ))}
      <p className="mb-3 text-base font-medium text-neutral-200">
        Likes ci-dessous : communs téléphone et ordinateur, la base ne dit pas d&apos;où vient un like.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <BarCard title="❤️ Posts les plus likés (7 jours)" rows={barRows(liked, pubLabel)}
          total={sumMap(liked)} unit="réactions" color="bg-red-500" />
        <BarCard title="👀 Posts les plus vus (30 jours)" rows={barRows(postsSeen, pubLabel)}
          total={sumMap(postsSeen)} unit="vues" />
        <BarCard title="🎬 Vidéos les plus regardées (30 jours)" rows={barRows(videos, pubLabel)}
          total={sumMap(videos)} unit="vues" color="bg-orange-500" />
        <BarCard title="🏙️ Villes les plus consultées" rows={barRows(cities, cityLabel)}
          total={sumMap(cities)} unit="visites" color="bg-green-500" />
      </div>
    </main>
  );
}
