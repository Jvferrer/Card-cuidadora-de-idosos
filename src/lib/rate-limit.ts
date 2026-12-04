const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const GLOBAL_KEY = "login";

type Bucket = { fails: number; blockedUntil: number };

const globalStore = globalThis as typeof globalThis & { __loginBuckets?: Map<string, Bucket> };

function buckets(): Map<string, Bucket> {
  globalStore.__loginBuckets ??= new Map<string, Bucket>();
  return globalStore.__loginBuckets;
}

export function isLoginBlocked(now = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const bucket = buckets().get(GLOBAL_KEY);
  if (!bucket || bucket.blockedUntil <= now) {
    if (bucket && bucket.blockedUntil <= now && bucket.fails >= MAX_FAILS) {
      buckets().delete(GLOBAL_KEY);
    }
    return { blocked: false, retryAfterSec: 0 };
  }
  return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)) };
}

export function registerLoginFailure(now = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const current = buckets().get(GLOBAL_KEY) ?? { fails: 0, blockedUntil: 0 };
  if (current.blockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((current.blockedUntil - now) / 1000)) };
  }
  const fails = current.fails + 1;
  const blockedUntil = fails >= MAX_FAILS ? now + LOCK_MS : 0;
  buckets().set(GLOBAL_KEY, { fails, blockedUntil });
  return {
    blocked: fails >= MAX_FAILS,
    retryAfterSec: blockedUntil ? Math.ceil(LOCK_MS / 1000) : 0,
  };
}

export function registerLoginSuccess(): void {
  buckets().delete(GLOBAL_KEY);
}

export function resetLoginAttempts(): void {
  buckets().clear();
}

export const LOGIN_MAX_FAILS = MAX_FAILS;
