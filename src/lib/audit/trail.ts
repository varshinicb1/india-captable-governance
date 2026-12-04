import crypto from "node:crypto";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { logger } from "@/lib/logger";
import { classifyNetwork, type CfProps, type NetworkInfo } from "./network";

/**
 * The one helper every feature calls to put a generated document, an export or a sensitive view on
 * the audit trail. It records, inside the hash-chained `audit_logs` entry:
 *  - who acted: user id, name, email and the role they acted under;
 *  - whose account it came from: the company and organisation the data belongs to, and the
 *    organisation the person works for when that is different (a CA/CS firm acting for a client);
 *  - where from: IP, country, network (ASN) and a VPN / Tor / proxy / data-centre verdict;
 *  - for documents: kind, title, the "as of" date and a SHA-256 of the bytes when the caller has them.
 *
 * It never throws: a failed audit write is logged and the caller carries on (the user still gets
 * their document). Use `recordAuditStrict` where the action must not happen without its entry.
 *
 * Usage from an API route, after `requirePermission`:
 *   await recordAudit(req, g.ctx, { action: "document.generated", resourceType: "shareholding_pattern",
 *     resourceId: id, summary: "Shareholding pattern exported", document: { kind: "shareholding_pattern", title, asOf } });
 *
 * From a server component (a page view): `await recordAudit(await auditRequestFromHeaders(), ctx, {...})`.
 */

export type AuditCategory = "document" | "export" | "view" | "share" | "signature" | "access" | "auth" | "team" | "settings";

/** The parts of an access context the trail needs. `AccessContext` from guard.ts fits as is. */
export interface AuditActor {
  userId: string;
  name: string;
  email: string;
  /** Organisation the record belongs to (the company's organisation for company-scoped actions). */
  firmId?: string | null;
  orgRole?: string | null;
  companyRole?: string | null;
  startup?: { id: string; slug: string; name: string; firmId: string } | null;
  memberships?: { orgs: { firmId: string; firmName: string; role: string }[]; companies?: { startupId: string; role: string }[] };
  session?: { sid?: string | null } | null;
}

/** Someone who is not signed in (an e-sign link, a data-room link, a client portal OTP). */
export interface AuditGuest {
  guest: true;
  label: string;
  email?: string | null;
  /** How they got in: "esign_link", "share_link", "portal_otp", ... */
  via: string;
}

export interface AuditEventInput {
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  category?: AuditCategory;
  /** Override the company the entry is filed under (defaults to the actor's startup). */
  startupId?: string | null;
  startupSlug?: string;
  /** Override the organisation that owns the record (defaults to the actor's firmId). */
  firmId?: string | null;
  /** When acting on behalf of another person's account (a firm for its client, an admin for a member). */
  onBehalfOf?: { kind: "company" | "organisation" | "investor" | "member"; id: string; name?: string } | null;
  document?: {
    kind: string;
    title: string;
    /** The date the document speaks as of (YYYY-MM-DD). */
    asOf?: string;
    format?: string;
    /** Bytes or text of the generated file; only its SHA-256 is stored. */
    content?: Uint8Array | string;
    sha256?: string;
  };
  metadata?: Record<string, unknown>;
}

export interface AuditTrailMeta {
  v: 1;
  category: AuditCategory;
  actor: {
    userId: string | null;
    name: string;
    email: string | null;
    role: string | null;
    guestVia?: string;
    /** sha256 of the session id: links entries from one sign-in without storing the session secret. */
    session?: string | null;
  };
  account: {
    firmId: string | null;
    startupId: string | null;
    startupName?: string | null;
    /** The organisation the acting person belongs to, when it is not the record's own organisation. */
    actorFirmId?: string | null;
    actorFirmName?: string | null;
    via: "organisation" | "company" | "guest" | "self";
    onBehalfOf?: AuditEventInput["onBehalfOf"];
  };
  network: NetworkInfo;
  document?: { kind: string; title: string; asOf?: string; format?: string; sha256?: string };
  at: string;
}

const isGuest = (a: AuditActor | AuditGuest | null): a is AuditGuest => Boolean(a && (a as AuditGuest).guest);

export function sha256Hex(content: Uint8Array | string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

/** Reads Cloudflare's `request.cf` for the current request, when running on Workers. */
async function currentCf(req: Request): Promise<CfProps | null> {
  const direct = (req as unknown as { cf?: CfProps }).cf;
  if (direct) return direct;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().cf as CfProps | undefined) ?? null;
  } catch {
    return null;
  }
}

/** A Request carrying the current page request's headers, for server components and server actions. */
export async function auditRequestFromHeaders(): Promise<Request> {
  const { headers } = await import("next/headers");
  const h = await headers();
  return new Request("https://audit.local/", { headers: new Headers(h) });
}

/** Builds the trail block without writing it. Pure apart from reading `request.cf`; exported for tests. */
export async function buildTrailMeta(req: Request | null, who: AuditActor | AuditGuest | null, input: AuditEventInput): Promise<AuditTrailMeta> {
  const headers = req?.headers ?? new Headers();
  const network = classifyNetwork(headers, req ? await currentCf(req) : null);
  const category = input.category ?? (input.document ? "document" : "view");
  const doc = input.document
    ? {
        kind: input.document.kind,
        title: input.document.title.slice(0, 200),
        ...(input.document.asOf ? { asOf: input.document.asOf } : {}),
        ...(input.document.format ? { format: input.document.format } : {}),
        ...(input.document.sha256 || input.document.content
          ? { sha256: input.document.sha256 ?? sha256Hex(input.document.content!) }
          : {}),
      }
    : undefined;

  if (isGuest(who) || !who) {
    return {
      v: 1,
      category,
      actor: { userId: null, name: who?.label ?? "Anonymous", email: who?.email ?? null, role: null, guestVia: who?.via ?? "anonymous" },
      account: {
        firmId: input.firmId ?? null,
        startupId: input.startupId ?? null,
        via: "guest",
        onBehalfOf: input.onBehalfOf ?? null,
      },
      network,
      ...(doc ? { document: doc } : {}),
      at: new Date().toISOString(),
    };
  }

  const firmId = input.firmId ?? who.firmId ?? who.startup?.firmId ?? null;
  const startupId = input.startupId !== undefined ? input.startupId : (who.startup?.id ?? null);
  const ownOrg = firmId ? who.memberships?.orgs.find((o) => o.firmId === firmId) : undefined;
  // The acting person's home organisation, when they are working on someone else's records.
  const home = !ownOrg ? who.memberships?.orgs[0] : undefined;
  const via: AuditTrailMeta["account"]["via"] = ownOrg ? "organisation" : who.companyRole ? "company" : firmId || startupId ? "company" : "self";
  return {
    v: 1,
    category,
    actor: {
      userId: who.userId,
      name: who.name,
      email: who.email,
      role: who.orgRole ?? who.companyRole ?? null,
      session: who.session?.sid ? sha256Hex(String(who.session.sid)).slice(0, 16) : null,
    },
    account: {
      firmId,
      startupId,
      startupName: who.startup && who.startup.id === startupId ? who.startup.name : null,
      ...(home ? { actorFirmId: home.firmId, actorFirmName: home.firmName } : {}),
      via,
      onBehalfOf: input.onBehalfOf ?? null,
    },
    network,
    ...(doc ? { document: doc } : {}),
    at: new Date().toISOString(),
  };
}

function actorLabel(who: AuditActor | AuditGuest | null): string {
  if (!who) return "Anonymous";
  if (isGuest(who)) return `${who.label} (${who.via.replace(/_/g, " ")})`;
  const role = who.orgRole ?? who.companyRole;
  return role ? `${who.name} (${role})` : who.name;
}

/** Writes the entry and returns it. Throws on failure. */
export async function recordAuditStrict(req: Request | null, who: AuditActor | AuditGuest | null, input: AuditEventInput) {
  const trail = await buildTrailMeta(req, who, input);
  const vpnNote = trail.network.vpnSuspected ? ` · ${trail.network.kind === "tor" ? "Tor" : "VPN/proxy likely"}` : "";
  return appendAuditEntry({
    startupId: trail.account.startupId,
    startupSlug: input.startupSlug ?? (!isGuest(who) && who?.startup ? who.startup.slug : undefined),
    actor: actorLabel(who),
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    summary: `${input.summary}${vpnNote}`.slice(0, 500),
    metadata: { ...(input.metadata ?? {}), trail },
  });
}

/** Writes the entry; never throws. Returns the entry, or null if the write failed. */
export async function recordAudit(req: Request | null, who: AuditActor | AuditGuest | null, input: AuditEventInput) {
  try {
    return await recordAuditStrict(req, who, input);
  } catch (err) {
    // Two isolates can race for the next sequence number; one retry settles it.
    try {
      return await recordAuditStrict(req, who, input);
    } catch {
      logger.error("audit.record_failed", { action: input.action, resourceType: input.resourceType, error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}

const recentViews = new Map<string, number>();

/**
 * Logs a sensitive view (a cap table, a register, a certificate). Repeat views of the same thing by
 * the same person within `windowMs` (default 60 s) collapse into one entry so a refresh doesn't
 * flood the trail; every distinct visit still lands.
 */
export async function recordSensitiveView(req: Request | null, who: AuditActor | AuditGuest | null, input: Omit<AuditEventInput, "category">, windowMs = 60_000) {
  const key = `${isGuest(who) ? `g:${who.email ?? who.label}` : (who?.userId ?? "anon")}|${input.action}|${input.resourceType}|${input.resourceId}`;
  const now = Date.now();
  const last = recentViews.get(key);
  if (last && now - last < windowMs) return null;
  recentViews.set(key, now);
  if (recentViews.size > 5000) {
    for (const [k, t] of recentViews) if (now - t > windowMs) recentViews.delete(k);
  }
  return recordAudit(req, who, { ...input, category: "view" });
}

/** Reads the trail block back out of an entry's metadata (older entries have none). */
export function readTrail(metadata: Record<string, unknown> | null | undefined): AuditTrailMeta | null {
  const t = metadata?.trail as AuditTrailMeta | undefined;
  return t && t.v === 1 && t.network ? t : null;
}
