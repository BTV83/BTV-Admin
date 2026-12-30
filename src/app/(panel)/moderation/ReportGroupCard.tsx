import { REPORT_REASON, TARGET_TYPE } from "@/lib/labels";
import { when } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { dismissReports } from "@/actions/reports";
import { hideContent, unhideContent } from "@/actions/content";
import { banUser, unbanUser } from "@/actions/users";
import type { ProfileLite } from "@/lib/profiles";
import type { ReportGroup } from "./types";

// A server component on purpose: dates are formatted here, once, in the
// server's timezone. Formatting them in a client component would render
// differently on the server and in a browser on another timezone, which React
// reports as a hydration mismatch.

export function ReportGroupCard({
  group,
  author,
  reporters,
}: {
  group: ReportGroup;
  author?: ProfileLite;
  reporters: Record<string, ProfileLite>;
}) {
  const isContent = group.targetType === "publication" || group.targetType === "comment";
  const deleted = isContent && group.targetText === null && group.targetCreatedAt === null;
  const fields = { targetType: group.targetType, targetId: group.targetId };

  return (
    <article className="rounded-xl border-2 border-neutral-900 bg-white p-5 text-neutral-900">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-neutral-900 bg-yellow-300 px-2 py-0.5 text-xs font-bold text-neutral-900">
          {TARGET_TYPE[group.targetType]}
        </span>

        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          {group.reports.length} signalement{group.reports.length > 1 ? "s" : ""}
        </span>

        {group.targetHiddenAt && (
          <span className="rounded-md bg-neutral-900 px-2 py-0.5 text-xs font-medium text-white">
            Masqué
          </span>
        )}

        {author?.banned_at && (
          <span className="rounded-md bg-red-100 px-2 py-0.5 text-xs font-medium text-red-900">
            Auteur banni
          </span>
        )}

        <span className="ml-auto text-xs font-medium text-neutral-700">
          {when(group.targetCreatedAt)}
        </span>
      </header>

      {group.targetType === "user" ? (
        <p className="mb-4 rounded-lg border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-semibold text-neutral-900">
          Utilisateur signalé :{" "}
          {author ? `@${author.username}${author.display_name ? ` (${author.display_name})` : ""}` : "compte introuvable"}
        </p>
      ) : group.targetType === "message" ? (
        <p className="mb-4 rounded-lg border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-semibold text-neutral-900">
          Message privé signalé (contenu non affiché ici).
        </p>
      ) : deleted ? (
        <p className="mb-4 rounded-lg border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-semibold text-neutral-900">
          Le contenu signalé n’existe plus (supprimé par son auteur).
        </p>
      ) : (
        <blockquote className="mb-4 rounded-lg border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-medium whitespace-pre-wrap text-neutral-900">
          {group.targetText || <span className="text-neutral-700 italic">(sans texte)</span>}
        </blockquote>
      )}

      {(group.photoUrls?.length || group.muxPlaybackId) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {group.photoUrls?.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element -- remote user media, optimisation disabled
            <img
              key={url}
              src={url}
              alt="Média signalé"
              className="h-24 w-24 rounded-lg border border-neutral-200 object-cover"
            />
          ))}
          {group.muxPlaybackId && (
            <a
              href={`https://stream.mux.com/${group.muxPlaybackId}.m3u8`}
              className="flex h-24 items-center rounded-lg border-2 border-neutral-900 bg-yellow-50 px-4 text-sm font-semibold text-neutral-900 hover:bg-yellow-100"
            >
              Vidéo ↗
            </a>
          )}
        </div>
      )}

      <p className="mb-3 text-sm font-medium text-neutral-800">
        {group.targetType === "user" ? "Utilisateur signalé : " : "Auteur : "}
        {author ? (
          <span className="font-bold text-neutral-900">
            @{author.username}
            {author.display_name && ` (${author.display_name})`}
          </span>
        ) : (
          "inconnu"
        )}
      </p>

      <ul className="mb-4 flex flex-col gap-2 border-t-2 border-neutral-300 pt-3">
        {group.reports.map((report) => (
          <li key={report.id} className="text-sm">
            <span className="font-bold text-neutral-900">
              {REPORT_REASON[report.reason] ?? report.reason}
            </span>
            <span className="font-medium text-neutral-700">
              {" "}
              · @{reporters[report.reporter_id]?.username ?? "inconnu"} ·{" "}
              {when(report.created_at)}
            </span>
            {report.details && (
              <p className="mt-0.5 font-medium text-neutral-800">« {report.details} »</p>
            )}
          </li>
        ))}
      </ul>

      <footer className="flex flex-wrap items-start gap-2 border-t-2 border-neutral-300 pt-4">
        {isContent && !deleted && !group.targetHiddenAt && (
          <p className="w-full text-xs text-neutral-600">
            Masquer = après contrôle visuel et confirmation que le contenu enfreint les règles :
            le MP d’alerte part alors automatiquement à l’auteur. Rien ne part au simple signalement.
            Évidents (violence, sexe, insultes, arnaque, spam) : Einstein écarte seul.
            Cas tendancieux : laisser en attente, Katy tranche.
          </p>
        )}
        <ActionForm action={dismissReports} label="Rejeter" fields={fields} />

        {isContent && !deleted &&
          (group.targetHiddenAt ? (
            <ActionForm action={unhideContent} label="Restaurer" fields={fields} />
          ) : (
            <ActionForm
              action={hideContent}
              label="Masquer"
              fields={fields}
              requiresReason
              danger
            />
          ))}

        {author &&
          (author.banned_at ? (
            <ActionForm
              action={unbanUser}
              label={group.targetType === "user" ? "Débannir l’utilisateur" : "Débannir l’auteur"}
              fields={{ userId: author.id }}
            />
          ) : (
            <ActionForm
              action={banUser}
              label={group.targetType === "user" ? "Bannir l’utilisateur signalé" : "Bannir l’auteur"}
              fields={{ userId: author.id }}
              requiresReason
              danger
            />
          ))}
      </footer>
    </article>
  );
}
