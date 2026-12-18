// Fenêtre « nouveau à contrôler » (pages pro, Katy 18/12/2026).
export function sevenDaysAgoIso(): string {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}
export function isRecent(iso: string | null | undefined): boolean {
  return !!iso && Date.now() - new Date(iso).getTime() < 7 * 24 * 60 * 60 * 1000;
}
