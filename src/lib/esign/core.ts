import crypto from "node:crypto";

/**
 * Pure e-sign logic: hashing, the per-envelope event chain, OTP handling and how each approval rule is
 * decided. No database access here, so every rule is unit tested.
 */

import { RULE_DECISIONS, type ApprovalRule, type Decision, type EnvelopeStatus } from "./labels";

export * from "./labels";

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

/** Stable JSON (sorted keys) so a hash never depends on property order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(",")}}`;
}

/** Hash of exactly what the signer sees: title and body, normalised line endings. */
export function documentHash(title: string, body: string): string {
  return sha256Hex(canonicalJson({ title: title.trim(), body: body.replace(/\r\n?/g, "\n") }));
}

export const EVENT_GENESIS = "0".repeat(64);

export interface EnvelopeEvent {
  seq: number;
  at: string;
  actor: string;
  action: string;
  ip: string | null;
  userAgent: string | null;
  detail: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export function eventHash(prevHash: string, e: Omit<EnvelopeEvent, "hash" | "prevHash">): string {
  return sha256Hex(
    `${prevHash}|${canonicalJson({ seq: e.seq, at: e.at, actor: e.actor, action: e.action, ip: e.ip, userAgent: e.userAgent, detail: e.detail })}`,
  );
}

export function verifyEventChain(events: EnvelopeEvent[]): { valid: boolean; brokenAt: number | null } {
  let prev = EVENT_GENESIS;
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i]!;
    if (e.seq !== i + 1 || e.prevHash !== prev || eventHash(prev, e) !== e.hash) return { valid: false, brokenAt: e.seq };
    prev = e.hash;
  }
  return { valid: true, brokenAt: null };
}

// ── Tokens and one-time codes ────────────────────────────────────────────────

export function newSigningToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSecret(value: string, pepper: Buffer | string): string {
  return crypto.createHmac("sha256", pepper).update(value, "utf8").digest("hex");
}

export function newOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;

// ── Signatures ───────────────────────────────────────────────────────────────

export const MAX_SIGNATURE_IMAGE_CHARS = 80_000;

/** A drawn signature must be a small PNG data URL; anything else is refused. */
export function validSignatureImage(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_SIGNATURE_IMAGE_CHARS &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value)
  );
}

// ── Deciding the outcome ─────────────────────────────────────────────────────

export interface SignerTally {
  decision: Decision | null;
  /** Votes for members' resolutions (shares held); 1 for directors. */
  weight: number;
  /** Interested directors are not counted under Sec 175 or for quorum. */
  interested: boolean;
}

export interface Outcome {
  status: EnvelopeStatus;
  reason: string;
}

/**
 * Decides the envelope's status from the answers so far.
 * - all_sign: complete when everyone has signed; fails if anyone declines.
 * - sec175: passed when a majority of directors entitled to vote approve; sent to a meeting when at least
 *   one third of the total directors ask for one (first proviso to Sec 175(1)).
 * - ordinary / special: votes cast are weighted by shares; decided once every member has voted or the
 *   window has closed (Sec 114).
 * - consent_95: shorter-notice consent needs members holding 95% of the voting power (Sec 101(1)).
 */
export function decideOutcome(rule: ApprovalRule, signers: SignerTally[], windowClosed: boolean): Outcome {
  const answered = signers.filter((s) => s.decision);
  const allAnswered = answered.length === signers.length && signers.length > 0;

  if (rule === "all_sign") {
    if (signers.some((s) => s.decision === "decline")) return { status: "failed", reason: "A signer declined." };
    if (allAnswered) return { status: "completed", reason: "Everyone has signed." };
    return { status: windowClosed ? "failed" : "sent", reason: windowClosed ? "The signing window closed before everyone signed." : "Waiting for signatures." };
  }

  if (rule === "sec175") {
    const total = signers.length;
    const entitled = signers.filter((s) => !s.interested);
    const approvals = entitled.filter((s) => s.decision === "approve").length;
    const dissents = entitled.filter((s) => s.decision === "dissent").length;
    const meetingAsks = signers.filter((s) => s.decision === "request_meeting").length;
    const majority = Math.floor(entitled.length / 2) + 1;
    if (total > 0 && meetingAsks * 3 >= total) {
      return { status: "referred_to_meeting", reason: `${meetingAsks} of ${total} directors asked for a meeting (one third or more), so it must be decided at a board meeting.` };
    }
    if (entitled.length === 0) return { status: "failed", reason: "No director is entitled to vote (all are interested)." };
    // SS-1 para 6.4: passed on the date the required majority assents, or the last date for replies.
    if (approvals >= majority) {
      return { status: "passed", reason: `Approved by ${approvals} of ${entitled.length} directors entitled to vote (majority needed: ${majority}).` };
    }
    const pendingEntitled = entitled.filter((s) => !s.decision).length;
    if (windowClosed || approvals + pendingEntitled < majority) {
      return { status: "failed", reason: `Not approved: ${approvals} approvals, ${dissents} dissents; ${majority} approvals were needed.` };
    }
    return { status: "sent", reason: `${approvals} of ${majority} approvals needed so far.` };
  }

  const totalWeight = signers.reduce((n, s) => n + s.weight, 0);
  const forW = signers.filter((s) => s.decision === "for").reduce((n, s) => n + s.weight, 0);
  const againstW = signers.filter((s) => s.decision === "against").reduce((n, s) => n + s.weight, 0);
  const pendingW = signers.filter((s) => !s.decision).reduce((n, s) => n + s.weight, 0);

  if (rule === "consent_95") {
    if (totalWeight > 0 && forW * 100 >= totalWeight * 95) return { status: "passed", reason: `Consent from ${pct(forW, totalWeight)} of voting power (95% needed).` };
    if ((forW + pendingW) * 100 < totalWeight * 95 || windowClosed) {
      return { status: "failed", reason: `Only ${pct(forW, totalWeight)} consented; 95% is needed.` };
    }
    return { status: "sent", reason: `${pct(forW, totalWeight)} consented so far; 95% needed.` };
  }

  // ordinary / special: decided on votes cast once everyone has voted or the window closed, or earlier
  // if the remaining votes cannot change the result.
  const passes = (f: number, a: number) => (rule === "ordinary" ? f > a : f > 0 && f >= 3 * a);
  const bestCase = passes(forW + pendingW, againstW);
  const worstCase = passes(forW, againstW + pendingW);
  const label = rule === "ordinary" ? "more votes for than against" : "votes for at least three times votes against";
  if (allAnswered || windowClosed || worstCase || !bestCase) {
    const ok = passes(forW, againstW);
    return {
      status: ok ? "passed" : "failed",
      reason: `${ok ? "Passed" : "Not passed"}: ${fmt(forW)} for, ${fmt(againstW)} against (${label}).`,
    };
  }
  return { status: "sent", reason: `${fmt(forW)} for, ${fmt(againstW)} against so far.` };
}

function pct(a: number, b: number): string {
  return b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "0%";
}
function fmt(n: number): string {
  return n.toLocaleString("en-IN");
}

export function isFinal(status: EnvelopeStatus): boolean {
  return status !== "draft" && status !== "sent";
}

