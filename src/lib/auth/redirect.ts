/** Internal destinations the app is willing to redirect to after a login or a sync. */
export const ALLOWED_NEXT = ['/dashboard', '/platino', '/resumen'] as const;
/** The yearly recap has one path per year. */
const RECAP_PATH = /^\/resumen\/\d{4}$/;

/**
 * Returns `value` only if it is an allowlisted internal path, otherwise `null`.
 * Used on both login (before it goes into `return_to`) and callback (before
 * redirecting), since the callback query string is attacker-controllable, and
 * on `/sync?from=`.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value) return null;
  return (ALLOWED_NEXT as readonly string[]).includes(value) || RECAP_PATH.test(value) ? value : null;
}
