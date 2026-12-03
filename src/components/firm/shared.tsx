"use client";

import type { ReactNode } from "react";

export interface Client {
  id: string;
  slug: string;
  name: string;
  cin: string;
  sector: string;
  city: string;
  state: string;
  stage: string;
}
export interface Staff {
  userId: string;
  name: string;
  role: string;
}
export interface Assignment {
  startupId: string;
  leadUserId: string | null;
  reviewerUserId: string | null;
}
export interface DocRequest {
  id: string;
  startupId: string;
  title: string;
  details: string;
  dueDate: string;
  status: "open" | "submitted" | "accepted" | "cancelled";
  remindersSent: number;
  lastRemindedAt: string | null;
  responseNote: string | null;
  responseFileId: string | null;
  respondedBy: string | null;
  respondedAt: string | null;
  createdBy: string;
  createdAt: string;
}
export interface UdinEntry {
  id: string;
  startupId: string | null;
  udin: string;
  body: string;
  certType: string;
  issuedOn: string;
  memberName: string;
  membershipNo: string;
  description: string;
  status: "active" | "revoked";
  createdBy: string;
}
export interface Branding {
  displayName: string;
  logoDataUrl: string;
  brandColor: string;
  tagline: string;
  supportEmail: string;
  referralCode: string | null;
}
export interface Overview {
  firm: { id: string; name: string; kind: string };
  me: { userId: string; role: string | null };
  can: Record<"assign" | "request" | "engagement" | "udin" | "udinRead" | "branding" | "refer" | "onboard" | "filings", boolean>;
  clients: Client[];
  staff: Staff[];
  assignments: Assignment[];
  requests: DocRequest[];
  engagement: Array<{ startupId: string; itemKey: string; done: boolean }>;
  udins: UdinEntry[];
  branding: Branding;
  referrals: Array<{ id: string; email: string; name: string; createdAt: string; joined: boolean }>;
  directors: Director[];
}
export interface Director {
  startupId: string;
  name: string;
  din: string | null;
  designation: string;
  kycLastFiled: string | null;
  dscExpiry: string | null;
}

export const todayIso = () => {
  // India date, so "overdue" flips at midnight IST.
  const d = new Date(Date.now() + 5.5 * 3600_000);
  return d.toISOString().slice(0, 10);
};

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<{ id: T; label: ReactNode }>; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto [scrollbar-width:none] rounded-full p-0.5 bg-surface-subtle border border-line" role="tablist">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              active ? "bg-surface-solid text-fg shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_var(--glass-edge)]" : "text-fg-muted hover:text-fg"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function StatusChip({ status, dueDate }: { status: DocRequest["status"]; dueDate: string }) {
  const late = status === "open" && dueDate < todayIso();
  const [label, cls] =
    status === "submitted"
      ? ["To review", "bg-chart-4/10 text-chart-4 border-chart-4/25"]
      : status === "accepted"
        ? ["Received", "bg-pos-soft text-pos border-pos/25"]
        : status === "cancelled"
          ? ["Cancelled", "bg-surface-subtle text-fg-muted border-line"]
          : late
            ? ["Overdue", "bg-late-soft text-late border-late/25"]
            : ["Waiting", "bg-due-soft text-due border-due/25"];
  return <span className={`chip ${cls}`}>{label}</span>;
}

export const REQUEST_PRESETS = [
  { title: "Bank statements", details: "All company bank accounts, PDF from the bank, for the period mentioned." },
  { title: "Directors' KYC", details: "PAN, Aadhaar (masked), address proof, email and mobile for each director." },
  { title: "Signed board resolution", details: "Scanned copy of the signed resolution with the date of the meeting." },
  { title: "Share application money proof", details: "Bank credit advice or FIRC for each investor's money." },
  { title: "Audited financial statements", details: "Signed balance sheet, P&L, notes and auditor's report." },
  { title: "Renewed DSC details", details: "Holder name, class, expiry date and the token's password handover." },
  { title: "Foreign investor KYC", details: "KYC from the AD bank and the FIRC for the remittance." },
] as const;
