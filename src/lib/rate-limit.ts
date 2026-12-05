import { sql } from "./db";

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

type AttemptResult = { blocked: boolean; retryAfterSec: number };

type AttemptRow = {
  fails: number | string;
  blocked_until: string | Date | null;
};

function platformIp(header: string | null): string {
  const candidate = (header ?? "").split(",")[0]?.trim() ?? "";
  if (!/^[0-9a-fA-F:.]+$/.test(candidate) || candidate.length > 64) return "";
  return candidate;
}

export function clientIp(request: Request): string {
  // The host writes this header from the connection it accepted.
  // x-real-ip and x-forwarded-for stay out: a visitor can set them and pick a new key.
  return platformIp(request.headers.get("x-vercel-forwarded-for")) || "untrusted";
}

function retryAfter(until: number, now: number): number {
  return Math.max(1, Math.ceil((until - now) / 1000));
}

async function readAttempt(ip: string): Promise<{ fails: number; blockedUntil: number }> {
  const [row] = await sql<AttemptRow>(
    `select fails, blocked_until from login_attempts where ip = $1`,
    [ip],
  );
  if (!row) return { fails: 0, blockedUntil: 0 };
  const blockedUntil = row.blocked_until == null ? 0 : new Date(row.blocked_until).getTime();
  return { fails: Number(row.fails) || 0, blockedUntil: Number.isNaN(blockedUntil) ? 0 : blockedUntil };
}

async function writeAttempt(ip: string, fails: number, blockedUntil: number | null): Promise<void> {
  await sql(
    `insert into login_attempts (ip, fails, blocked_until)
     values ($1, $2, $3)
     on conflict (ip) do update set fails = excluded.fails, blocked_until = excluded.blocked_until`,
    [ip, fails, blockedUntil == null ? null : new Date(blockedUntil).toISOString()],
  );
}

export async function isLoginBlocked(ip: string, now = Date.now()): Promise<AttemptResult> {
  const current = await readAttempt(ip);
  if (current.blockedUntil <= now) {
    if (current.blockedUntil > 0 && current.fails >= MAX_FAILS) {
      await sql(`delete from login_attempts where ip = $1`, [ip]);
    }
    return { blocked: false, retryAfterSec: 0 };
  }
  return { blocked: true, retryAfterSec: retryAfter(current.blockedUntil, now) };
}

export async function registerLoginFailure(ip: string, now = Date.now()): Promise<AttemptResult> {
  const current = await readAttempt(ip);
  if (current.blockedUntil > now) {
    return { blocked: true, retryAfterSec: retryAfter(current.blockedUntil, now) };
  }
  const fails = (current.blockedUntil > 0 ? 0 : current.fails) + 1;
  const blockedUntil = fails >= MAX_FAILS ? now + LOCK_MS : null;
  await writeAttempt(ip, fails, blockedUntil);
  return {
    blocked: blockedUntil != null,
    retryAfterSec: blockedUntil == null ? 0 : Math.ceil(LOCK_MS / 1000),
  };
}

export async function registerLoginSuccess(ip: string): Promise<void> {
  await sql(`delete from login_attempts where ip = $1`, [ip]);
}

export async function resetLoginAttempts(): Promise<void> {
  await sql(`delete from login_attempts`);
}

export const LOGIN_MAX_FAILS = MAX_FAILS;
