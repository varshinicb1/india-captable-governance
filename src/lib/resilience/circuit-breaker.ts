export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number;
  cooldownMs?: number;
  halfOpenSuccesses?: number;
}

export interface CircuitSnapshot {
  name: string;
  state: CircuitState;
  consecutiveFailures: number;
  totalCalls: number;
  totalFailures: number;
  totalFallbacks: number;
  lastError: string | null;
  openedAt: string | null;
}

export class CircuitBreaker {
  readonly name: string;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly halfOpenSuccesses: number;

  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private halfOpenOkCount = 0;
  private openedAtMs: number | null = null;
  private totalCalls = 0;
  private totalFailures = 0;
  private totalFallbacks = 0;
  private lastError: string | null = null;

  constructor(opts: CircuitBreakerOptions) {
    this.name = opts.name;
    this.failureThreshold = opts.failureThreshold ?? 3;
    this.cooldownMs = opts.cooldownMs ?? 30_000;
    this.halfOpenSuccesses = opts.halfOpenSuccesses ?? 1;
  }

  getState(nowMs = Date.now()): CircuitState {
    if (this.state === "OPEN" && this.openedAtMs !== null && nowMs - this.openedAtMs >= this.cooldownMs) {
      this.state = "HALF_OPEN";
      this.halfOpenOkCount = 0;
    }
    return this.state;
  }

  snapshot(nowMs = Date.now()): CircuitSnapshot {
    return {
      name: this.name,
      state: this.getState(nowMs),
      consecutiveFailures: this.consecutiveFailures,
      totalCalls: this.totalCalls,
      totalFailures: this.totalFailures,
      totalFallbacks: this.totalFallbacks,
      lastError: this.lastError,
      openedAt: this.openedAtMs ? new Date(this.openedAtMs).toISOString() : null,
    };
  }

  reset(): void {
    this.state = "CLOSED";
    this.consecutiveFailures = 0;
    this.halfOpenOkCount = 0;
    this.openedAtMs = null;
    this.lastError = null;
  }

  async execute<T>(action: () => Promise<T>, fallback?: (err: unknown) => Promise<T> | T, nowMs = Date.now()): Promise<T> {
    this.totalCalls++;
    const current = this.getState(nowMs);
    if (current === "OPEN") {
      if (fallback) {
        this.totalFallbacks++;
        return fallback(new Error(`Circuit "${this.name}" is OPEN`));
      }
      throw new Error(`Circuit "${this.name}" is OPEN`);
    }

    try {
      const result = await action();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err, nowMs);
      if (fallback) {
        this.totalFallbacks++;
        return fallback(err);
      }
      throw err;
    }
  }

  private onSuccess() {
    this.consecutiveFailures = 0;
    this.lastError = null;
    if (this.state === "HALF_OPEN") {
      this.halfOpenOkCount++;
      if (this.halfOpenOkCount >= this.halfOpenSuccesses) {
        this.state = "CLOSED";
        this.openedAtMs = null;
      }
    }
  }

  private onFailure(err: unknown, nowMs: number) {
    this.totalFailures++;
    this.consecutiveFailures++;
    this.lastError = err instanceof Error ? err.message : String(err);
    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAtMs = nowMs;
    }
  }
}

const g = globalThis as unknown as { __circuitBreakers?: Map<string, CircuitBreaker> };
const registry = (g.__circuitBreakers ??= new Map<string, CircuitBreaker>());

export function getCircuitBreaker(opts: CircuitBreakerOptions): CircuitBreaker {
  let cb = registry.get(opts.name);
  if (!cb) {
    cb = new CircuitBreaker(opts);
    registry.set(opts.name, cb);
  }
  return cb;
}

export function listCircuitSnapshots(): CircuitSnapshot[] {
  return [...registry.values()].map((cb) => cb.snapshot());
}
