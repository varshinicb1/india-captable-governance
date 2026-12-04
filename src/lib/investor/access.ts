import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { StartupRow, UserRow } from "@/lib/access/accounts";
import { getEntitlementsReadOnly } from "@/lib/billing/entitlements";
import { hasFeature } from "@/lib/billing/catalog";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { buildRegisters } from "@/lib/registers/registers";
import { loadHolderView, type PortalCompanyView } from "@/lib/portal/store";
import { listUpdates, type InvestorUpdate } from "@/lib/portal/updates";
import { listFiles } from "@/lib/files/vault";
import { readTrail, recordAudit, recordSensitiveView, type AuditActor } from "@/lib/audit/trail";
import { logger } from "@/lib/logger";
import {
  buildSharedCapTable,
  capTableAccess,
  effectiveMode,
  holderCategories,
  sameName,
  type AccessMode,
  type CapTableAccess,
  type InvestorCategory,
  type SharedCapTable,
} from "./categories";
import {
  autoLinkedStartups,
  countLinkView,
  findActiveLink,
  getRules,
  latestRequest,
  listSharedFiles,
  recordAutoLink,
  type CapLink,
  type SharedKind,
} from "./store";

/**
 * The investor view. Every function here starts from the signed-in user's own company memberships
 * (role "investor") and the holder name a company admin linked to them; nothing about which company or
 * which holder ever comes from the request. A person sees only companies they hold in, and only their own
 * holdings and certificates; other holders appear only by name and holding, and only when the company allows it.
 */

export interface InvestorLink {
  startup: StartupRow;
  /** Name on the cap table this person holds as (empty until the company links it). */
  holder: string;
}

type User = Pick<UserRow, "id" | "name" | "email" | "emailVerifiedAt">;

/** Every company where this user is an investor, from their own memberships. */
export async function listInvestorLinks(userId: string): Promise<InvestorLink[]> {
  const db = await getDb();
  const rows = await db
    .select({ m: schema.companyMemberships, s: schema.startups })
    .from(schema.companyMemberships)
    .innerJoin(schema.startups, eq(schema.startups.id, schema.companyMemberships.startupId))
    .innerJoin(schema.firms, eq(schema.firms.id, schema.startups.firmId))
    .where(and(eq(schema.companyMemberships.userId, userId), eq(schema.companyMemberships.role, "investor"), isNull(schema.firms.deletedAt)));
  return rows
    .map((r) => ({ startup: r.s, holder: r.m.holderName?.trim() ?? "" }))
    .sort((a, b) => a.startup.name.localeCompare(b.startup.name));
}

/** One company for this investor, or null (which callers turn into a 404, so other companies don't leak). */
export async function getInvestorLink(userId: string, slug: string): Promise<InvestorLink | null> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > 120) return null;
  return (await listInvestorLinks(userId)).find((l) => l.startup.slug === slug) ?? null;
}

async function autoAccessAllowed(firmId: string): Promise<boolean> {
  try {
    const ent = await getEntitlementsReadOnly(firmId);
    return !ent.readOnly && hasFeature(ent.plan, "investorAutoAccess");
  } catch {
    return false;
  }
}

/**
 * Automatic access (higher plans): when a company records a shareholder's email on its cap table, that person
 * gets the investor view as soon as they sign in with that verified address. No link and no request.
 * A link the company later removes is never re-created.
 */
export async function claimAutomaticAccess(user: User): Promise<number> {
  if (!user.emailVerifiedAt) return 0;
  const email = user.email.trim().toLowerCase();
  if (!email) return 0;
  try {
    const db = await getDb();
    const matches = await db
      .select({ st: schema.stakeholders, s: schema.startups })
      .from(schema.stakeholders)
      .innerJoin(schema.startups, eq(schema.startups.id, schema.stakeholders.startupId))
      .innerJoin(schema.firms, eq(schema.firms.id, schema.startups.firmId))
      .where(and(sql`lower(trim(${schema.stakeholders.email})) = ${email}`, isNull(schema.firms.deletedAt)));
    if (matches.length === 0) return 0;
    const already = await autoLinkedStartups(user.id);
    const existing = await db
      .select({ startupId: schema.companyMemberships.startupId })
      .from(schema.companyMemberships)
      .where(eq(schema.companyMemberships.userId, user.id));
    const member = new Set(existing.map((e) => e.startupId));
    const byStartup = new Map<string, { startup: StartupRow; names: string[] }>();
    for (const m of matches) {
      const e = byStartup.get(m.s.id) ?? { startup: m.s, names: [] };
      e.names.push(m.st.name);
      byStartup.set(m.s.id, e);
    }
    let linked = 0;
    for (const { startup, names } of byStartup.values()) {
      if (member.has(startup.id) || already.has(startup.id)) continue;
      if (names.length !== 1) continue; // one email on two holders: ambiguous, leave it to the company to invite
      const holder = names[0]!.trim();
      if (!(await autoAccessAllowed(startup.firmId))) continue;
      const instruments = await getInstruments(startup.id);
      if (holderCategories(instruments, holder).length === 0) continue; // option holders use My equity, by invitation
      if (!(await recordAutoLink(startup.id, user.id, holder))) continue;
      await db
        .insert(schema.companyMemberships)
        .values({ startupId: startup.id, userId: user.id, role: "investor", holderName: holder })
        .onConflictDoNothing();
      await recordAudit(null, investorActor(startup, user), {
        action: "investor.auto_linked",
        category: "access",
        resourceType: "company_membership",
        resourceId: user.id,
        summary: `${holder} signed in and now sees their investor view (automatic access)`,
        metadata: { holder },
      });
      linked++;
    }
    return linked;
  } catch (err) {
    logger.warn("Automatic investor access check failed", { error: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}

export interface InvestorAccessState {
  categories: InvestorCategory[];
  mode: AccessMode;
  capTable: CapTableAccess;
}

export async function accessState(link: InvestorLink, userId: string): Promise<InvestorAccessState> {
  const instruments = await getInstruments(link.startup.id);
  const categories = link.holder ? holderCategories(instruments, link.holder) : [];
  const [rules, auto, latest] = await Promise.all([getRules(link.startup.id), autoAccessAllowed(link.startup.firmId), latestRequest(link.startup.id, userId)]);
  const mode = effectiveMode(categories, rules, auto);
  return { categories, mode, capTable: capTableAccess(mode, latest) };
}

export interface OwnCertificate {
  certNo: number;
  date: string;
  kind: string;
  series: string;
  quantity: number;
  distinctive: string;
  folio: string | null;
}

/**
 * This holder's own share certificates, numbered as in the company's full register so the numbers match the
 * certificates the company issues. Other holders' rows never leave this function.
 */
export async function ownCertificates(startup: StartupRow, holder: string): Promise<OwnCertificate[]> {
  if (!holder.trim()) return [];
  const ledger = await getLedgerData(startup);
  const instruments = await getInstruments(startup.id);
  const registers = buildRegisters({
    company: { name: startup.name, cin: startup.cin, faceValueInr: startup.faceValueInr },
    events: ledger.events,
    instruments,
    stakeholders: ledger.stakeholders,
  });
  const folio = ledger.stakeholders.find((s) => sameName(s.name, holder))?.folio ?? null;
  return registers.allotments
    .map((a, i) => ({ a, certNo: i + 1 }))
    .filter(({ a }) => sameName(a.allottee, holder) && (a.kind === "equity" || a.kind === "ccps"))
    .map(({ a, certNo }) => ({ certNo, date: a.date, kind: a.kind, series: a.series, quantity: a.quantity, distinctive: a.distinctive, folio: folio || null }));
}

export interface SharedFileView {
  id: string;
  name: string;
  kind: SharedKind;
  sizeBytes: number;
  mimeType: string;
  sharedAt: string;
}

/** Files the company chose to share with its investors (MIS reports and other documents). */
export async function sharedFilesFor(startupId: string): Promise<SharedFileView[]> {
  const shared = await listSharedFiles(startupId);
  if (shared.length === 0) return [];
  const files = new Map((await listFiles(startupId)).map((f) => [f.id, f]));
  return shared.flatMap((s) => {
    const f = files.get(s.fileId);
    if (!f || f.deletedAt) return [];
    return [{ id: f.id, name: f.name, kind: s.kind, sizeBytes: f.sizeBytes, mimeType: f.mimeType, sharedAt: s.sharedAt }];
  });
}

export interface InvestorCompanyView {
  startup: { slug: string; name: string; cin: string; city: string; stage: string };
  holder: string;
  holdings: PortalCompanyView | null;
  access: InvestorAccessState;
  certificates: OwnCertificate[];
  updates: InvestorUpdate[];
  files: SharedFileView[];
}

export async function loadInvestorCompany(link: InvestorLink, userId: string, opts: { updates?: number } = {}): Promise<InvestorCompanyView> {
  const s = link.startup;
  const [holdings, access, certificates, updates, files] = await Promise.all([
    link.holder ? loadHolderView({ startup: s, holderName: link.holder, companyRole: "investor" }) : Promise.resolve(null),
    accessState(link, userId),
    ownCertificates(s, link.holder),
    listUpdates(s.id, opts.updates ?? 10),
    sharedFilesFor(s.id),
  ]);
  return {
    startup: { slug: s.slug, name: s.name, cin: s.cin, city: s.city, stage: s.stage },
    holder: link.holder,
    holdings,
    access,
    certificates,
    updates,
    files,
  };
}

/** Notifies the company's admins; at most one alert per viewer per hour, while every view is in the audit trail. */
async function notifyCompany(startup: StartupRow, exceptUserId: string, viewerKey: string, title: string, body: string) {
  const { notifyCompanyMembers } = await import("@/lib/notifications/sweep");
  const hour = new Date().toISOString().slice(0, 13);
  await notifyCompanyMembers({
    startupId: startup.id,
    exceptUserId,
    perm: "captable:write",
    notification: {
      kind: "investor_captable_view",
      dedupeKey: `inv-cap-view:${startup.id}:${viewerKey}:${hour}`,
      title,
      body,
      url: `/portal/${startup.slug}/investors`,
      severity: "info",
    },
  });
}

/** Request headers as the audit helper takes them: an API route's Request, or a page's `headers()`. */
export type ViewSource = Request | Headers | Iterable<[string, string]>;

function asRequest(src: ViewSource): Request {
  if (src instanceof Request) return src;
  return new Request("https://audit.local/", { headers: new Headers(src as HeadersInit) });
}

/** The investor as the audit trail records them: their own account, acting on the company they hold in. */
export function investorActor(startup: Pick<StartupRow, "id" | "slug" | "name" | "firmId">, user: Pick<UserRow, "id" | "name" | "email">): AuditActor {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    companyRole: "investor",
    startup: { id: startup.id, slug: startup.slug, name: startup.name, firmId: startup.firmId },
  };
}

/** "From India, through a VPN or proxy." for the company's alert, from the entry's trail block. */
function whereFrom(entry: { metadata?: unknown } | null, prefix: string): string {
  const net = readTrail((entry?.metadata ?? null) as Record<string, unknown> | null)?.network;
  if (!net) return `${prefix}.`;
  return `${prefix}${net.country ? `, in ${net.country}` : ""}${net.vpnSuspected ? ", through a VPN, proxy or hosting network" : ""}.`;
}

/**
 * Opens the cap table for an investor, or says why not. Every successful view is written to the audit trail
 * (with IP, network and account) and the company is notified.
 */
export async function viewCapTableAsInvestor(
  link: InvestorLink,
  user: Pick<UserRow, "id" | "name" | "email">,
  src: ViewSource,
): Promise<{ ok: true; table: SharedCapTable; via: "auto" | "approved" } | { ok: false; access: CapTableAccess }> {
  const state = await accessState(link, user.id);
  if (state.capTable.state !== "open") return { ok: false, access: state.capTable };
  const table = buildSharedCapTable(await getInstruments(link.startup.id));
  // Repeat views within a minute collapse into one entry (and the alert is hourly anyway).
  const entry = await recordSensitiveView(asRequest(src), investorActor(link.startup, user), {
    action: "investor.captable_viewed",
    resourceType: "cap_table",
    resourceId: link.startup.id,
    summary: `${link.holder || user.name} viewed the cap table (investor view)`,
    onBehalfOf: { kind: "investor", id: user.id, name: link.holder || user.name },
    metadata: { holder: link.holder, via: state.capTable.via },
  });
  if (entry) {
    await notifyCompany(link.startup, user.id, `user:${user.id}`, `${link.holder || user.name} viewed your cap table`, whereFrom(entry, "From the investor view"));
  }
  return { ok: true, table, via: state.capTable.via };
}

/** Logs that an investor opened their own SH-1 certificates (a generated document). */
export async function auditCertificateView(link: InvestorLink, user: Pick<UserRow, "id" | "name" | "email">, src: ViewSource, count: number) {
  await recordSensitiveView(asRequest(src), investorActor(link.startup, user), {
    action: "investor.certificate_viewed",
    resourceType: "share_certificate",
    resourceId: link.startup.id,
    summary: `${link.holder} opened their share certificates (${count})`,
    onBehalfOf: { kind: "investor", id: user.id, name: link.holder },
    document: { kind: "share_certificate_sh1", title: `SH-1 share certificates of ${link.holder} (${count})` },
    metadata: { holder: link.holder, count },
  });
}

/** Public share link: the company's lower-plan way to show the cap table to anyone with the link. */
export async function viewCapTableByLink(
  token: string,
  src: ViewSource,
): Promise<{ ok: true; link: CapLink; startup: StartupRow; table: SharedCapTable } | { ok: false }> {
  const link = await findActiveLink(token);
  if (!link) return { ok: false };
  const db = await getDb();
  const [row] = await db
    .select({ s: schema.startups, f: schema.firms })
    .from(schema.startups)
    .innerJoin(schema.firms, eq(schema.firms.id, schema.startups.firmId))
    .where(eq(schema.startups.id, link.startupId))
    .limit(1);
  if (!row || row.f.deletedAt) return { ok: false };
  // The link stops working when the plan no longer includes it (the data stays; only sharing pauses).
  const ent = await getEntitlementsReadOnly(row.s.firmId).catch(() => null);
  if (!ent || !hasFeature(ent.plan, "capTableLink")) return { ok: false };
  const table = buildSharedCapTable(await getInstruments(row.s.id));
  await countLinkView(link.id);
  const req = asRequest(src);
  // Every open of a link is its own entry: the viewer is anonymous, so there is no one to collapse repeats by.
  const entry = await recordAudit(req, { guest: true, label: `Share link "${link.label}"`, via: "share_link" }, {
    action: "investor.captable_viewed_by_link",
    category: "view",
    startupId: row.s.id,
    startupSlug: row.s.slug,
    firmId: row.s.firmId,
    resourceType: "cap_table",
    resourceId: link.id,
    summary: `Cap table viewed through the share link "${link.label}"`,
    metadata: { linkId: link.id, label: link.label },
  });
  const net = readTrail((entry?.metadata ?? null) as Record<string, unknown> | null)?.network;
  await notifyCompany(
    row.s,
    "00000000-0000-0000-0000-000000000000",
    `link:${link.id}:${net?.ip ?? "unknown"}`,
    `Your cap table link "${link.label}" was opened`,
    whereFrom(entry, "From the share link"),
  );
  return { ok: true, link, startup: row.s, table };
}
