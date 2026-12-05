import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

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

async function sessionInDb(hash: string): Promise<boolean> {
  try {
    const rows = await sql<{ token_hash: string }>(
      `select token_hash from sessions where token_hash = $1`,
      [hash],
    );
    return Boolean(rows[0]);
  } catch {
    return false;
  }
}

async function saveSession(hash: string): Promise<void> {
  try {
    await sql(`insert into sessions (token_hash) values ($1) on conflict (token_hash) do nothing`, [
      hash,
    ]);
    const extra = await sql<{ token_hash: string }>(
      `select token_hash from sessions order by created_at desc offset $1`,
      [MAX_SESSIONS],
    );
    for (const row of extra) {
      sessions().delete(row.token_hash);
      await sql(`delete from sessions where token_hash = $1`, [row.token_hash]);
    }
  } catch {
    // This process still keeps the session in memory.
  }
}

export async function isAuthorized(request: Request): Promise<boolean> {
  if (accessCode() === "") return isOpenAccess();
  const got = readCookie(request);
  if (!got || !TOKEN_RE.test(got)) return false;
  const hash = hashToken(got);
  if (sessions().has(hash)) return true;
  if (await sessionInDb(hash)) {
    sessions().add(hash);
    return true;
  }
  return false;
}

export async function revokeRequestSession(request: Request): Promise<void> {
  const got = readCookie(request);
  if (!got || !TOKEN_RE.test(got)) return;
  const hash = hashToken(got);
  sessions().delete(hash);
  try {
    await sql(`delete from sessions where token_hash = $1`, [hash]);
  } catch {
    // Cookie is still cleared by the caller.
  }
}

function cookieFlags(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

export function loginCookie(token = createSession()): string {
  return `${COOKIE}=${token}; ${cookieFlags()}; Max-Age=31536000`;
}

export async function issueLoginCookie(): Promise<string> {
  const token = createSession();
  await saveSession(hashToken(token));
  return loginCookie(token);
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
