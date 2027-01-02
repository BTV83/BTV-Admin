"use client";

import { useEffect, useState } from "react";

// Graphiques Température (démo validée par Katy le 2026-12-29 :
// jauge, barres en %, heures de visite), branchés sur les vrais
// chiffres calculés côté serveur. Animation à l'ouverture seulement,
// aucune donnée d'exemple. Fond sombre et jaune gardés (2026-12-30).

function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return mounted;
}

function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    const duration = 850;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown.toLocaleString("fr-FR")}</>;
}

export type TemperaturePerson = {
  username: string;
  city: string;
  lastSeenLabel: string;
};
export type TemperatureKpi = {
  label: string;
  value: number;
  people?: TemperaturePerson[];
};

function PeopleList({ title, people, onClose }: {
  title: string;
  people: TemperaturePerson[];
  onClose: () => void;
}) {
  return (
    <section aria-label={title} className="mb-6 rounded-xl border-2 border-yellow-400 bg-neutral-950 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-lg font-extrabold text-yellow-300">
          {title} : {people.length.toLocaleString("fr-FR")}
        </h3>
        <button type="button" onClick={onClose}
          className="shrink-0 rounded-lg border-2 border-yellow-400 px-3 py-1 font-extrabold text-yellow-300">
          Fermer
        </button>
      </div>
      {people.length === 0 ? (
        <p className="font-medium text-neutral-100">Personne dans cette case pour le moment.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-700">
          {people.map((person, index) => (
            <li key={`${person.username}-${index}`} className="py-3 text-neutral-100">
              <div className="font-extrabold text-yellow-300">@{person.username}</div>
              <div className="font-medium">{person.city}</div>
              <div className="text-sm font-medium text-neutral-300">
                Dernière présence : {person.lastSeenLabel}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AnimatedKpis({ items }: { items: TemperatureKpi[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const current = selected === null ? null : items[selected];
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {items.map((item, index) => {
          const content = (
            <>
              <div className="text-3xl font-extrabold text-yellow-300">
                <CountUp value={item.value} />
              </div>
              <div className="text-sm font-bold text-neutral-100">{item.label}</div>
              {item.people && (
                <div className="mt-2 text-xs font-extrabold text-yellow-300">
                  Cliquer pour voir qui c&apos;est
                </div>
              )}
            </>
          );
          const className = "rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4 text-left";
          return item.people ? (
            <button key={item.label} type="button" aria-expanded={selected === index}
              onClick={() => setSelected(selected === index ? null : index)}
              className={`${className} cursor-pointer hover:bg-neutral-800 focus:outline-none focus:ring-4 focus:ring-yellow-300`}>
              {content}
            </button>
          ) : (
            <div key={item.label} className={className}>{content}</div>
          );
        })}
      </div>
      {current?.people && (
        <PeopleList title={current.label} people={current.people} onClose={() => setSelected(null)} />
      )}
    </>
  );
}

export function TemperatureGauge({
  percent,
  present,
  total,
  label,
  people,
}: {
  percent: number;
  present: number;
  total: number;
  label: string;
  people?: TemperaturePerson[];
}) {
  const mounted = useMounted();
  const [open, setOpen] = useState(false);
  const clamped = Math.max(0, Math.min(100, percent));
  // Même échelle que la démo validée : 35° = froid, 40° = bouillant.
  const degrees = 35 + clamped / 20;
  const degreesText = degrees.toFixed(1).replace(".", ",");
  return (
    <section
      aria-label={`Température ${degreesText} degrés, ${label}`}
      className="mb-6 grid gap-4 rounded-xl border-2 border-yellow-400 bg-neutral-900 p-5 md:grid-cols-[1.2fr_.8fr] md:items-center"
    >
      <div>
        <h2 className="mb-2 text-xl font-extrabold text-yellow-300">
          🌡️ {label}
        </h2>
        <p className="text-base font-medium leading-relaxed text-neutral-100">
          <b className="text-yellow-300">{present.toLocaleString("fr-FR")}</b> habitants
          venus sur 7 jours, sur{" "}
          <b className="text-yellow-300">{total.toLocaleString("fr-FR")}</b> habitants
          au total. La jauge monte toute seule quand plus d&apos;habitants reviennent.
        </p>
        <p className="mt-2 text-sm font-medium text-neutral-300">
          Mesure réelle commencée le 31 décembre : les téléphones pas encore à jour
          ne sont pas encore comptés, la jauge va donc monter avec les mises à jour.
        </p>
        {people && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
            className="mt-3 rounded-lg border-2 border-yellow-400 px-3 py-2 font-extrabold text-yellow-300">
            Voir qui est venu sur 7 jours
          </button>
        )}
      </div>
      <div className="rounded-xl border-2 border-yellow-400 bg-neutral-950 p-4">
        <div className="text-5xl font-extrabold text-yellow-300">{degreesText}°</div>
        <div className="mt-1 text-sm font-bold text-neutral-200">
          {clamped.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % des habitants venus sur 7 jours
        </div>
        <div
          className="mt-4 h-6 overflow-hidden rounded-full border-2 border-yellow-400 bg-neutral-800"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(clamped)}
          aria-label="Part des habitants venus sur 7 jours"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-green-500 via-yellow-400 to-orange-500 transition-[width] duration-1000 ease-out motion-reduce:transition-none"
            style={{ width: mounted ? `${Math.max(clamped, clamped > 0 ? 2 : 0)}%` : "0%" }}
          />
        </div>
        <div className="mt-2 flex justify-between text-xs font-extrabold text-neutral-200">
          <span>Froid</span>
          <span>Tiède</span>
          <span>Chaud</span>
          <span>Bouillant</span>
        </div>
      </div>
      {open && people && (
        <div className="md:col-span-2">
          <PeopleList title="Présents 7 jours" people={people} onClose={() => setOpen(false)} />
        </div>
      )}
    </section>
  );
}

export type BarRow = { label: string; value: number; people?: TemperaturePerson[] };

export function BarCard({
  title,
  rows,
  total,
  unit,
  color = "bg-yellow-400",
}: {
  title: string;
  rows: BarRow[];
  /** Dénominateur des % ; par défaut la somme des lignes affichées. */
  total?: number;
  unit: string;
  color?: string;
}) {
  const mounted = useMounted();
  const [selected, setSelected] = useState<number | null>(null);
  const denominator = total ?? rows.reduce((sum, row) => sum + row.value, 0);
  const max = Math.max(0, ...rows.map((row) => row.value));
  return (
    <section className="rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4">
      <h2 className="mb-3 text-lg font-extrabold text-yellow-300">{title}</h2>
      {rows.length === 0 || denominator === 0 ? (
        <p className="text-neutral-200">Pas encore de données.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((row, index) => {
            const share = (row.value / denominator) * 100;
            const width = max > 0 ? (row.value / max) * 100 : 0;
            return (
              <li key={row.label}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-neutral-100">
                  {row.people ? (
                    <button type="button" aria-expanded={selected === index}
                      onClick={() => setSelected(selected === index ? null : index)}
                      className="min-w-0 text-left font-bold text-yellow-300 underline">
                      {row.label} — voir qui
                    </button>
                  ) : (
                    <span className="min-w-0 font-bold">{row.label}</span>
                  )}
                  <span className="shrink-0 font-extrabold text-yellow-300">
                    {share.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
                    <span className="ml-2 text-sm font-bold text-neutral-200">
                      {row.value.toLocaleString("fr-FR")} {unit}
                    </span>
                  </span>
                </div>
                <div
                  className="h-4 overflow-hidden rounded-full bg-neutral-800"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share)}
                  aria-label={`${row.label} : ${share.toFixed(1)} %`}
                >
                  <div
                    className={`h-full rounded-full ${color} transition-[width] duration-1000 ease-out motion-reduce:transition-none`}
                    style={{ width: mounted ? `${width}%` : "0%" }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {selected !== null && rows[selected]?.people && (
        <div className="mt-4">
          <PeopleList title={rows[selected].label} people={rows[selected].people}
            onClose={() => setSelected(null)} />
        </div>
      )}
    </section>
  );
}

export function HoursChart({
  rows,
  total,
}: {
  rows: BarRow[];
  total: number;
}) {
  const mounted = useMounted();
  const max = Math.max(0, ...rows.map((row) => row.value));
  const peak = rows.find((row) => row.value === max && max > 0);
  return (
    <section className="mb-6 rounded-xl border-2 border-yellow-400 bg-neutral-900 p-4">
      <h2 className="mb-1 text-lg font-extrabold text-yellow-300">
        🕐 À quelle heure ils viennent (30 jours, heure de Paris)
      </h2>
      <p className="mb-4 text-sm font-medium text-neutral-200">
        {total === 0
          ? "Pas encore de visite mesurée."
          : `${total.toLocaleString("fr-FR")} événements de visite mesurés` +
            (peak ? `, pic vers ${peak.label} avec ${peak.value.toLocaleString("fr-FR")} événements.` : ".") +
            " Mesure commencée le 31 décembre."}
      </p>
      {total > 0 && (
        <div className="flex h-44 items-end gap-1 sm:gap-2" aria-label="Heures de visite par tranche de deux heures">
          {rows.map((row) => {
            const height = max > 0 ? Math.max(row.value > 0 ? 4 : 0, (row.value / max) * 100) : 0;
            const isPeak = row.value === max && max > 0;
            return (
              <div key={row.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className={`text-xs font-extrabold ${isPeak ? "text-orange-300" : "text-yellow-300"}`}>
                  {row.value > 0 ? row.value.toLocaleString("fr-FR") : ""}
                </span>
                <div
                  title={`${row.label} : ${row.value} événements`}
                  className={`w-full max-w-11 rounded-t-md border-2 transition-[height] duration-1000 ease-out motion-reduce:transition-none ${
                    isPeak ? "border-orange-300 bg-orange-500" : "border-yellow-400 bg-yellow-400"
                  }`}
                  style={{ height: mounted ? `${height}%` : "0%" }}
                />
                <span className="text-[11px] font-extrabold text-neutral-200">{row.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
