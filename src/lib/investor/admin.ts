import { readTrail } from "@/lib/audit/trail";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { StartupRow } from "@/lib/access/accounts";
import { getEntitlementsReadOnly } from "@/lib/billing/entitlements";
import { hasFeature } from "@/lib/billing/catalog";
import { getInstruments } from "@/lib/queries";
import { listFiles } from "@/lib/files/vault";
import { effectiveMode, holderCategories, type AccessMode, type InvestorCategory } from "./categories";
import { getRules, listCompanyRequests, listLinks, listSharedFiles, type AccessRequest, type CapLink, type Rules, type SharedKind } from "./store";

/** Everything a company admin sees on the investor access page. */
export interface InvestorAdminState {
  rules: Rules;
  plan: { autoAccess: boolean; shareLink: boolean };
  investors: Array<{ userId: string; name: string; holder: string; categories: InvestorCategory[]; mode: AccessMode; request: AccessRequest | null }>;
  requests: Array<AccessRequest & { name: string }>;
  links: CapLink[];
  files: Array<{ id: string; name: string; categoryLabel: string; updatedAt: string; shared: SharedKind | null }>;
  views: Array<{ at: string; actor: string; summary: string; country: string | null; vpnOrHosting: boolean | null; ip: string | null }>;
}

const VIEW_ACTIONS = ["investor.captable_viewed", "investor.captable_viewed_by_link", "investor.certificate_viewed"];

export async function loadAdminState(startup: StartupRow): Promise<InvestorAdminState> {
  const db = await getDb();
  const [rules, requests, links, shared, files, instruments, ent, members, audit] = await Promise.all([
    getRules(startup.id),
    listCompanyRequests(startup.id),
    listLinks(startup.id),
    listSharedFiles(startup.id),
    listFiles(startup.id),
    getInstruments(startup.id),
    getEntitlementsReadOnly(startup.firmId).catch(() => null),
    db
      .select({ userId: schema.companyMemberships.userId, holder: schema.companyMemberships.holderName, name: schema.workspaceUsers.name })
      .from(schema.companyMemberships)
      .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.companyMemberships.userId))
      .where(and(eq(schema.companyMemberships.startupId, startup.id), eq(schema.companyMemberships.role, "investor"))),
    db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.startupId, startup.id), inArray(schema.auditLogs.action, VIEW_ACTIONS)))
      .orderBy(desc(schema.auditLogs.seq))
      .limit(30),
  ]);
  const plan = {
    autoAccess: Boolean(ent && !ent.readOnly && hasFeature(ent.plan, "investorAutoAccess")),
    shareLink: Boolean(ent && hasFeature(ent.plan, "capTableLink")),
  };
  const byUser = new Map(requests.map((r) => [r.userId, r]));
  const names = new Map(members.map((m) => [m.userId, m.name]));
  const sharedBy = new Map(shared.map((s) => [s.fileId, s.kind]));
  return {
    rules,
    plan,
    investors: members
      .map((m) => {
        const holder = m.holder?.trim() ?? "";
        const categories = holder ? holderCategories(instruments, holder) : [];
        return { userId: m.userId, name: m.name, holder, categories, mode: effectiveMode(categories, rules, plan.autoAccess), request: byUser.get(m.userId) ?? null };
      })
      .sort((a, b) => (a.holder || a.name).localeCompare(b.holder || b.name)),
    requests: requests.map((r) => ({ ...r, name: names.get(r.userId) ?? r.holder })),
    links,
    files: files
      .filter((f) => !f.deletedAt)
      .map((f) => ({ id: f.id, name: f.name, categoryLabel: f.categoryLabel, updatedAt: f.updatedAt, shared: sharedBy.get(f.id) ?? null })),
    views: audit.map((a) => {
      const m = (a.metadata ?? {}) as Record<string, unknown>;
      // Entries from the shared audit helper carry a trail block; the first live week's entries are flat.
      const net = readTrail(m)?.network;
      return {
        at: a.createdAt.toISOString(),
        actor: a.actor,
        summary: a.summary,
        country: net ? net.country : typeof m.country === "string" ? m.country : null,
        vpnOrHosting: net ? net.vpnSuspected : typeof m.vpnOrHosting === "boolean" ? m.vpnOrHosting : null,
        ip: net ? net.ip : typeof m.ip === "string" ? m.ip : null,
      };
    }),
  };
}
