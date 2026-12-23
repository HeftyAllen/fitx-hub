/** Where to send someone after signing in. Only paths inside this app are accepted. */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const path = value.split(/[?#]/)[0];
  return path === "/" || path === "/auth" ? null : value;
}

export function signInPath(returnTo: string) {
  const next = safeReturnPath(returnTo);
  return next ? `/auth?next=${encodeURIComponent(next)}` : "/auth";
}
