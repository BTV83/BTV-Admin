import { logoutAction } from "@/app/login/actions";

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button
        type="submit"
        className="rounded-lg border-2 border-neutral-900 bg-white text-neutral-900 px-3 py-1.5 text-sm font-medium hover:bg-neutral-50"
      >
        Se déconnecter
      </button>
    </form>
  );
}
