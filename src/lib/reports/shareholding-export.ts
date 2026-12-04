import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getInstruments, toDomain, type StartupRow } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { listDirectorsForCompanies } from "@/lib/registers/g2-store";
import { rowsOf } from "@/lib/security/store";
import { buildShareholdingPattern, type ShareholdingPattern } from "./shareholding";

/**
 * Everything the one-click shareholding pattern PDF needs, gathered on the server so the export is
 * recorded on the audit trail before the person gets it. The PDF itself is drawn in the browser
 * (jsPDF, lazily loaded) to keep the Worker small. Names and holdings only: PAN and addresses of
 * shareholders never leave the server here.
 */

export interface ExportLetterhead {
  companyName: string;
  cin: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  gstin: string;
  /** PNG or JPEG data URL, when the company uploaded one small enough to embed. */
  logoDataUrl: string | null;
  accent: string;
}

export interface ExportSignatory {
  name: string;
  din: string | null;
  designation: string;
}

export interface ShareholdingExport {
  exportRef: string;
  /** The download date in India (YYYY-MM-DD); the pattern speaks as of this date. */
  asOf: string;
  asOfLabel: string;
  generatedAt: string;
  letterhead: ExportLetterhead;
  pattern: ShareholdingPattern;
  holders: { name: string; category: string; issuedShares: number; issuedPct: number; fdPct: number }[];
  signatories: ExportSignatory[];
  /** True when signatures come from the director register; false = blank lines for the board to fill. */
  signatoriesFromRegister: boolean;
}

/** Today's date in India, whatever the server's clock zone. */
export function indiaDate(now = new Date()): { iso: string; label: string } {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const label = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(now);
  return { iso, label };
}

function designationLabel(raw: string): string {
  const d = raw.replace(/_/g, " ").trim().toLowerCase();
  if (!d || d === "director") return "Director";
  const label = d.endsWith("director") ? d : `${d} director`;
  return label.replace(/^\w/, (c) => c.toUpperCase());
}

const HEX = /^#[0-9a-f]{6}$/i;
const LOGO = /^data:image\/(png|jpe?g);base64,/i;

async function findLetterhead(startup: StartupRow): Promise<Record<string, unknown> | null> {
  const db = await getDb();
  try {
    // Same organisation only; matched by CIN, else by name. Ops tables are created lazily, so a missing table is fine.
    const rows = rowsOf(
      await db.execute(sql`
        SELECT * FROM "company_letterheads"
        WHERE "firm_id" = ${startup.firmId}::uuid
          AND ((${startup.cin} <> '' AND upper("cin") = upper(${startup.cin})) OR lower("company_name") = lower(${startup.name}))
        ORDER BY (upper("cin") = upper(${startup.cin})) DESC
        LIMIT 1`),
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function prepareShareholdingExport(startup: StartupRow, now = new Date()): Promise<ShareholdingExport> {
  const db = await getDb();
  const [instruments, profiles, directors, lh] = await Promise.all([
    getInstruments(startup.id),
    db
      .select({ name: schema.stakeholders.name, category: schema.stakeholders.category, residentStatus: schema.stakeholders.residentStatus })
      .from(schema.stakeholders)
      .where(eq(schema.stakeholders.startupId, startup.id)),
    listDirectorsForCompanies([startup.id]),
    findLetterhead(startup),
  ]);
  const domain = instruments.map(toDomain);
  const pattern = buildShareholdingPattern(domain, profiles);
  const cap = buildCapTable(domain);
  const holders = cap.holdings
    .filter((h) => h.issuedShares > 0)
    .sort((a, b) => b.issuedShares - a.issuedShares)
    .map((h) => ({
      name: h.holder,
      category: h.holderType,
      issuedShares: h.issuedShares,
      issuedPct: cap.totalIssued > 0 ? h.issuedShares / cap.totalIssued : 0,
      fdPct: h.fdPct,
    }));

  const active = directors.filter((d) => d.active && d.name.trim());
  const signatories: ExportSignatory[] = active.map((d) => ({
    name: d.name,
    din: d.din,
    designation: designationLabel(d.designation),
  }));
  // No director register yet: two blank director lines, as Sec 174/SS-1 practice expects at least two.
  const fallback: ExportSignatory[] = [
    { name: "", din: null, designation: "Director" },
    { name: "", din: null, designation: "Director" },
  ];

  const str = (k: string) => (lh && lh[k] != null ? String(lh[k]) : "");
  const logo = str("logo_data_url");
  const accent = str("accent_color");
  const { iso, label } = indiaDate(now);
  return {
    exportRef: `SHP-${iso.replace(/-/g, "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    asOf: iso,
    asOfLabel: label,
    generatedAt: now.toISOString(),
    letterhead: {
      companyName: str("company_name") || startup.name,
      cin: str("cin") || startup.cin,
      address: str("registered_address") || [startup.city, startup.state].filter(Boolean).join(", "),
      email: str("email"),
      phone: str("phone"),
      website: str("website"),
      gstin: str("gstin"),
      logoDataUrl: LOGO.test(logo) && logo.length < 400_000 ? logo : null,
      accent: HEX.test(accent) ? accent : "#1d1b18",
    },
    pattern,
    holders,
    signatories: signatories.length > 0 ? signatories.slice(0, 12) : fallback,
    signatoriesFromRegister: signatories.length > 0,
  };
}
