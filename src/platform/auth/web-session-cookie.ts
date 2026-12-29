// src/platform/auth/web-session-cookie.ts

// el prefijo __Host- obliga a Secure, Path=/ y sin Domain
const COOKIE_NAME = "__Host-ff_refresh";
const ATTRIBUTES = "Path=/; HttpOnly; Secure; SameSite=Strict";
const PERSISTENT_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

// el valor lleva "p." (se conserva al cerrar el navegador) o "s." para mantener la elección al rotar
type WebSession = { refreshToken: string; remember: boolean };

function buildSessionCookie({ refreshToken, remember }: WebSession): string {
  const value = `${remember ? "p" : "s"}.${refreshToken}`;
  const maxAge = remember ? `; Max-Age=${PERSISTENT_MAX_AGE_SECONDS}` : "";
  return `${COOKIE_NAME}=${value}; ${ATTRIBUTES}${maxAge}`;
}

function buildClearedSessionCookie(): string {
  return `${COOKIE_NAME}=; ${ATTRIBUTES}; Max-Age=0`;
}

function readSessionCookie(header: string | undefined): WebSession | null {
  const prefix = `${COOKIE_NAME}=`;
  const pair = header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  const match = pair?.slice(prefix.length).match(/^([ps])\.(.+)$/);
  if (!match?.[1] || !match[2]) return null;

  return { remember: match[1] === "p", refreshToken: match[2] };
}

export type { WebSession };
export { buildClearedSessionCookie, buildSessionCookie, readSessionCookie };
