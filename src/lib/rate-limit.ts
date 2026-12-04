const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

type Bucket = { fails: number; blockedUntil: number };

const buckets = new Map<string, Bucket>();

export function loginClientKey(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const hops = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return (hops.at(-1) || "local").slice(0, 64);
}

export function isLoginBlocked(key: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const bucket = buckets.get(key);
  if (!bucket || bucket.blockedUntil <= now) {
    if (bucket && bucket.blockedUntil <= now && bucket.fails >= MAX_FAILS) {
      buckets.delete(key);
    }
    return { blocked: false, retryAfterSec: 0 };
  }
  return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)) };
}

export function registerLoginFailure(key: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const current = buckets.get(key) ?? { fails: 0, blockedUntil: 0 };
  if (current.blockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((current.blockedUntil - now) / 1000)) };
  }
  const fails = current.fails + 1;
  const blockedUntil = fails >= MAX_FAILS ? now + LOCK_MS : 0;
  buckets.set(key, { fails, blockedUntil });
  return {
    blocked: fails >= MAX_FAILS,
    retryAfterSec: blockedUntil ? Math.ceil(LOCK_MS / 1000) : 0,
  };
}

export function registerLoginSuccess(key: string): void {
  buckets.delete(key);
}

export function resetLoginAttempts(): void {
  buckets.clear();
}

export const LOGIN_MAX_FAILS = MAX_FAILS;
