/**
 * Pure helpers for the firm workspace: the client onboarding checklist and the staff workload view.
 * No I/O, so the browser bundle and tests can share them.
 */

export const ENGAGEMENT_ITEMS = [
  { key: "engagement_letter", label: "Engagement letter signed", hint: "Use the Professional engagement template in Templates." },
  { key: "noc_previous", label: "NOC from the previous CA/CS", hint: "Professional courtesy before taking over a client." },
  { key: "kyc_directors", label: "Directors' KYC collected", hint: "PAN, address proof and DIN for every director." },
  { key: "dsc_details", label: "DSC holders and expiry dates noted", hint: "Who holds each DSC and when it runs out." },
  { key: "mca_master", label: "MCA master data checked", hint: "Name, status, capital and directors match MCA." },
  { key: "past_filings", label: "Past filings and SRNs collected", hint: "Last two years of annual and event filings." },
  { key: "registers", label: "Statutory registers received", hint: "Members, transfers, allotments, charges, directors." },
  { key: "cap_table", label: "Cap table set up in Stakethread", hint: "Import or enter the current shareholding." },
  { key: "client_invited", label: "Client users invited", hint: "Founders get their own login and only see their company." },
  { key: "fees_agreed", label: "Fees and billing agreed", hint: "Scope, fees and billing cycle in writing." },
] as const;

export type EngagementKey = (typeof ENGAGEMENT_ITEMS)[number]["key"];
export const ENGAGEMENT_KEYS = new Set<string>(ENGAGEMENT_ITEMS.map((i) => i.key));

export interface WorkloadInput {
  staff: Array<{ userId: string; name: string; role: string }>;
  assignments: Array<{ startupId: string; leadUserId: string | null; reviewerUserId: string | null }>;
  requests: Array<{ startupId: string; status: string; dueDate: string }>;
  /** Open filing items per client, if known. */
  openFilings?: Record<string, { open: number; overdue: number }>;
  clientIds: string[];
  today: string;
}

export interface WorkloadRow {
  userId: string | null;
  name: string;
  role: string;
  leadClients: number;
  reviewClients: number;
  openRequests: number;
  overdueRequests: number;
  awaitingReview: number;
  openFilings: number;
  overdueFilings: number;
}

/** One row per staff member (plus "Unassigned"), counting the work on the clients they lead. */
export function buildWorkload(input: WorkloadInput): WorkloadRow[] {
  const leadOf = new Map<string, string | null>();
  for (const id of input.clientIds) leadOf.set(id, null);
  const byUser = new Map<string | null, WorkloadRow>();
  const row = (userId: string | null): WorkloadRow => {
    let r = byUser.get(userId);
    if (!r) {
      const s = input.staff.find((x) => x.userId === userId);
      r = {
        userId,
        name: userId ? (s?.name ?? "Former member") : "Unassigned",
        role: s?.role ?? "",
        leadClients: 0,
        reviewClients: 0,
        openRequests: 0,
        overdueRequests: 0,
        awaitingReview: 0,
        openFilings: 0,
        overdueFilings: 0,
      };
      byUser.set(userId, r);
    }
    return r;
  };
  for (const s of input.staff) row(s.userId);
  for (const a of input.assignments) {
    if (!leadOf.has(a.startupId)) continue;
    leadOf.set(a.startupId, a.leadUserId);
    if (a.reviewerUserId) row(a.reviewerUserId).reviewClients += 1;
  }
  for (const [clientId, lead] of leadOf) {
    const r = row(lead);
    r.leadClients += 1;
    const f = input.openFilings?.[clientId];
    if (f) {
      r.openFilings += f.open;
      r.overdueFilings += f.overdue;
    }
  }
  for (const q of input.requests) {
    if (!leadOf.has(q.startupId)) continue;
    const r = row(leadOf.get(q.startupId) ?? null);
    if (q.status === "open") {
      r.openRequests += 1;
      if (q.dueDate < input.today) r.overdueRequests += 1;
    } else if (q.status === "submitted") r.awaitingReview += 1;
  }
  const out = [...byUser.values()];
  const unassigned = out.find((r) => r.userId === null);
  return [
    ...out.filter((r) => r.userId !== null).sort((a, b) => b.leadClients - a.leadClients || a.name.localeCompare(b.name)),
    ...(unassigned && unassigned.leadClients > 0 ? [unassigned] : []),
  ];
}

/** Days between two YYYY-MM-DD dates (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
