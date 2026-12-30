import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { can, type Permission } from "@/lib/types";
import { LogoutButton } from "@/components/LogoutButton";

const NAV: { href: string; label: string; permission?: Permission }[] = [
  { href: "/", label: "Tableau de bord" },
  { href: "/moderation", label: "Modération", permission: "moderate" },
  { href: "/users", label: "Utilisateurs", permission: "manage_users" },
  { href: "/content", label: "Contenus", permission: "moderate" },
  { href: "/pro-pages", label: "Pages pro", permission: "moderate" },
  { href: "/stories", label: "Stories", permission: "moderate" },
  { href: "/cities", label: "Communes", permission: "manage_cities" },
  { href: "/meteo", label: "Météo" },
  { href: "/temperature", label: "🌡️ Température" },
  { href: "/audit", label: "Journal", permission: "view_audit" },
  { href: "/team", label: "Équipe", permission: "manage_team" },
];

/**
 * Shell for every authenticated page. requireAdmin() here covers the whole
 * group, and each page calls it again with its own permission — the nav is only
 * a convenience, never the thing that keeps a role out of a section.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { admin } = await requireAdmin();
  const links = NAV.filter((l) => !l.permission || can(admin.role, l.permission));

  return (
    <div className="flex min-h-screen">
      <header className="w-64 shrink-0 border-r-2 border-yellow-400 bg-neutral-950">
        <div className="sticky top-0 flex flex-col gap-4 px-4 py-4">
          <nav className="flex flex-col gap-2">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="block w-full rounded-lg border-2 border-yellow-400 bg-neutral-900 px-4 py-3 text-lg font-extrabold text-yellow-300 hover:bg-yellow-400 hover:text-black"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex flex-col items-start gap-3">
            <span className="text-sm font-bold break-all text-neutral-100">
              {admin.email} · {admin.role}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="min-w-0 flex-1 bg-neutral-950 text-neutral-100">{children}</main>
    </div>
  );
}
