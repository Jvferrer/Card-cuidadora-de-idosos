import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "financeiro_ok";
const TOKEN_RE = /^[a-f0-9]{64}$/;
const MAX_SESSIONS = 10;

const globalStore = globalThis as typeof globalThis & { __financeSessions?: Set<string> };

function sessions(): Set<string> {
  globalStore.__financeSessions ??= new Set<string>();
  return globalStore.__financeSessions;
}

export function accessCode(): string {
  return process.env.FINANCEIRO_ACCESS_CODE?.trim() ?? "";
}

export function isOpenAccess(): boolean {
  return accessCode() === "" && process.env.NODE_ENV !== "production";
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(): string {
  const token = randomBytes(32).toString("hex");
  const store = sessions();
  store.add(hashToken(token));
  if (store.size > MAX_SESSIONS) {
    const oldest = store.values().next().value;
    if (oldest) store.delete(oldest);
  }
  return token;
}

function readCookie(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));
  return match ? match.slice(COOKIE.length + 1) : null;
}

export function isAuthorized(request: Request): boolean {
  if (accessCode() === "") return isOpenAccess();
  const got = readCookie(request);
  if (!got || !TOKEN_RE.test(got)) return false;
  return sessions().has(hashToken(got));
}

export function revokeRequestSession(request: Request): void {
  const got = readCookie(request);
  if (got && TOKEN_RE.test(got)) sessions().delete(hashToken(got));
}

function cookieFlags(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

export function loginCookie(token = createSession()): string {
  return `${COOKIE}=${token}; ${cookieFlags()}; Max-Age=31536000`;
}

export function logoutCookie(): string {
  return `${COOKIE}=; ${cookieFlags()}; Max-Age=0`;
}

export function unauthorized(): Response {
  return Response.json(
    { error: "unauthorized" },
    { status: 401, headers: { "cache-control": "private, no-store" } },
  );
}

export function codesEqual(got: string, expected: string): boolean {
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function resetSessions(): void {
  sessions().clear();
}
