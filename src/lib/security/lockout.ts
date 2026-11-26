export interface LockoutStatus {
  locked: boolean;
  attempts: number;
  retryAfterSec: number;
  lockedUntilMs: number | null;
}

interface Bucket {
  attempts: number;
  lastAttemptMs: number;
  lockedUntilMs: number | null;
}

const g = globalThis as unknown as { __lockoutStore?: Map<string, Bucket> };
const store = (g.__lockoutStore ??= new Map<string, Bucket>());

const MAX_FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000; // 30s -> 60s -> 120s -> 240s -> capped at 15m
const MAX_LOCKOUT_MS = 15 * 60_000;
const DECAY_WINDOW_MS = 15 * 60_000;

export function normalizeLockoutKey(email: string, ip = "local"): string {
  return `${email.trim().toLowerCase()}|${ip}`;
}

export function checkLockout(key: string, nowMs = Date.now()): LockoutStatus {
  const b = store.get(key);
  if (!b) return { locked: false, attempts: 0, retryAfterSec: 0, lockedUntilMs: null };
  if (nowMs - b.lastAttemptMs > DECAY_WINDOW_MS && (!b.lockedUntilMs || nowMs >= b.lockedUntilMs)) {
    store.delete(key);
    return { locked: false, attempts: 0, retryAfterSec: 0, lockedUntilMs: null };
  }
  if (b.lockedUntilMs && nowMs < b.lockedUntilMs) {
    return {
      locked: true,
      attempts: b.attempts,
      retryAfterSec: Math.max(1, Math.ceil((b.lockedUntilMs - nowMs) / 1000)),
      lockedUntilMs: b.lockedUntilMs,
    };
  }
  return { locked: false, attempts: b.attempts, retryAfterSec: 0, lockedUntilMs: null };
}

export function recordFailedAttempt(key: string, nowMs = Date.now()): LockoutStatus {
  const current = store.get(key);
  const attempts = (current && nowMs - current.lastAttemptMs <= DECAY_WINDOW_MS ? current.attempts : 0) + 1;
  let lockedUntilMs: number | null = null;
  if (attempts >= MAX_FREE_ATTEMPTS) {
    const exponent = attempts - MAX_FREE_ATTEMPTS;
    const duration = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** exponent);
    lockedUntilMs = nowMs + duration;
  }
  store.set(key, { attempts, lastAttemptMs: nowMs, lockedUntilMs });
  return checkLockout(key, nowMs);
}

export function clearLockout(key: string): void {
  store.delete(key);
}

export function resetAllLockouts(): void {
  store.clear();
}
