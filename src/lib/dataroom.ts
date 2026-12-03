export type DataRoomRole = "founder" | "ca_cs" | "investor" | "auditor";

export const ROLE_META: Record<DataRoomRole, { label: string; permissions: string; tone: "blue" | "violet" | "emerald" | "amber" }> = {
  founder: {
    label: "Founder",
    permissions: "Full data room, cap-table export, drafts and link management",
    tone: "blue",
  },
  ca_cs: {
    label: "CA / CS",
    permissions: "Secretarial registers, draft review, filing checklists and compliance pack",
    tone: "violet",
  },
  investor: {
    label: "Investor",
    permissions: "Read-only, watermarked diligence view with file downloads; no editing or re-sharing",
    tone: "emerald",
  },
  auditor: {
    label: "Auditor",
    permissions: "Read-only audit trail, registers and cap-table snapshot",
    tone: "amber",
  },
};

export type LinkState = "active" | "expired" | "revoked";

export function linkState(l: { expiresAt: Date; revokedAt: Date | null }, now = new Date()): LinkState {
  if (l.revokedAt) return "revoked";
  return l.expiresAt.getTime() <= now.getTime() ? "expired" : "active";
}
