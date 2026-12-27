import { DurableObject } from "cloudflare:workers";

/**
 * One small object for each person, holding their open MyCA sessions in memory, so Cloudflare's many servers share
 * them. MyCA allows a person 30 new sessions in 10 minutes. Nothing is ever written to this object's storage: when it
 * goes, the sessions go, and the next request opens a new one. Who may use a session is checked before it is asked for.
 */

export interface Kept {
  company: string;
  accessToken: string;
  businessId: string;
  until: number;
}
/** Cloudflare lets an idle object go after about 10 seconds. A waiting timer keeps it for this long after its last use. */
const STAY_MS = 120_000;

export class BooksSessions extends DurableObject {
  private kept = new Map<string, Kept>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  private stay() {
    clearTimeout(this.timer);
    this.timer = this.kept.size > 0 ? setTimeout(() => this.kept.clear(), STAY_MS) : undefined;
  }

  async read(key: string): Promise<Kept | null> {
    const s = this.kept.get(key);
    if (s && s.until <= Date.now()) this.kept.delete(key);
    this.stay();
    return this.kept.get(key) ?? null;
  }

  async keep(key: string, s: Kept): Promise<void> {
    this.kept.set(key, s);
    this.stay();
  }

  /** One ended session, by its token, or every session for one company. */
  async forget(which: { token: string } | { company: string }): Promise<void> {
    for (const [key, s] of this.kept) if ("token" in which ? s.accessToken === which.token : s.company === which.company) this.kept.delete(key);
    this.stay();
  }
}
