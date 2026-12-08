import { emptyCompany, isoDate, money, pick, type Json, type McaCompany, type McaProvider } from "../types";

/**
 * Sandbox (sandbox.co.in) "Company Master Data", a paid API. Documented call (developer.sandbox.co.in,
 * checked 2026-12-07): POST /kyc/mca/company/master-data with { cin }, JWT from POST /authenticate
 * (x-api-key + x-api-secret). Its fields match MCA's master data (no directors or charges).
 * Needs SANDBOX_API_KEY and SANDBOX_API_SECRET.
 */

const HOST = () => (process.env.SANDBOX_API_HOST?.trim() || "https://api.sandbox.co.in").replace(/\/+$/, "");
const version = () => process.env.SANDBOX_API_VERSION?.trim() || "1.0";

let cachedToken: { token: string; until: number } | null = null;

async function token(signal: AbortSignal): Promise<string> {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.token;
  const r = await fetch(`${HOST()}/authenticate`, {
    method: "POST",
    signal,
    headers: { "x-api-key": process.env.SANDBOX_API_KEY!.trim(), "x-api-secret": process.env.SANDBOX_API_SECRET!.trim(), "x-api-version": version() },
  });
  if (!r.ok) throw new Error(`Sandbox sign-in failed (${r.status})`);
  const j = (await r.json()) as { access_token?: string; data?: { access_token?: string } };
  const t = j.access_token ?? j.data?.access_token;
  if (!t) throw new Error("Sandbox sign-in returned no token");
  cachedToken = { token: t, until: Date.now() + 20 * 3600_000 };
  return t;
}

/** Reads Sandbox's answer (and older layouts some keys still return). Exported for tests. */
export function parseSandbox(cin: string, raw: unknown): McaCompany | null {
  const root = (raw ?? {}) as Json;
  const data = ((root.data as Json | undefined)?.company_master_data ?? root.data ?? root.company_master_data ?? root) as Json;
  const name = pick(data, "company_name", "companyName", "llp_name", "name");
  if (!name) return null;
  const list = (data.directors ?? data.signatories ?? data["directors/signatory_details"] ?? (root.data as Json | undefined)?.["directors/signatory_details"] ?? []) as unknown;
  const directors = Array.isArray(list)
    ? (list as Json[]).slice(0, 50).map((d) => ({
        din: pick(d, "din", "din/pan", "din_pan").replace(/\D/g, "").length === 8 ? pick(d, "din", "din/pan", "din_pan").replace(/\D/g, "") : "",
        name: pick(d, "name", "director_name", "full_name"),
        designation: pick(d, "designation", "role"),
        appointedOn: isoDate(pick(d, "begin_date", "date_of_appointment", "appointment_date")),
        ceasedOn: isoDate(pick(d, "end_date", "cessation_date", "date_of_cessation")),
      })).filter((d) => d.name)
    : [];
  return {
    ...emptyCompany(cin),
    cin: (pick(data, "cin", "llpin") || cin).toUpperCase(),
    name,
    status: pick(data, "company_status", "company_status(for_efiling)", "status", "llp_status"),
    roc: pick(data, "company_roc_code", "roc_code", "roc"),
    category: pick(data, "company_category", "category"),
    subCategory: pick(data, "company_sub_category", "company_subcategory", "sub_category"),
    companyClass: pick(data, "company_class", "class_of_company"),
    incorporatedOn: isoDate(pick(data, "company_registration_date", "date_of_incorporation", "incorporation_date")),
    registeredAddress: pick(data, "registered_office_address", "registered_address", "address"),
    email: pick(data, "email_id", "email"),
    listed: pick(data, "listing_status"),
    nicCode: pick(data, "nic_code"),
    industry: pick(data, "company_industrial_classification"),
    authorisedCapitalInr: money(pick(data, "authorized_capital", "authorised_capital(rs)", "authorised_capital")),
    paidUpCapitalInr: money(pick(data, "paidup_capital", "paid_up_capital(rs)", "paid_up_capital")),
    lastAgmDate: isoDate(pick(data, "date_of_last_agm", "last_agm_date")),
    lastBalanceSheetDate: isoDate(pick(data, "date_of_balance_sheet", "last_balance_sheet_date")),
    directors,
  };
}

export const sandboxProvider: McaProvider = {
  id: "sandbox",
  label: "MCA master data via Sandbox",
  free: false,
  covers: ["master"],
  configured: () => Boolean(process.env.SANDBOX_API_KEY?.trim() && process.env.SANDBOX_API_SECRET?.trim()),
  async fetch(cin, signal) {
    try {
      const t = await token(signal);
      const r = await fetch(`${HOST()}/kyc/mca/company/master-data`, {
        method: "POST",
        signal,
        headers: { authorization: t, "x-api-key": process.env.SANDBOX_API_KEY!.trim(), "x-api-version": version(), "content-type": "application/json" },
        body: JSON.stringify({ cin }),
      });
      const body = (await r.json().catch(() => ({}))) as Json;
      if (r.status === 521 || r.status === 404) return null;
      if (r.status === 401 || r.status === 403) cachedToken = null;
      if (!r.ok) throw new Error(pick(body, "message") || `Sandbox answered ${r.status}`);
      const company = parseSandbox(cin, body);
      if (!company) return null;
      const asOf = isoDate(pick((body.data ?? {}) as Json, "updated_at").slice(0, 10));
      return { company, asOf };
    } catch (e) {
      if (/sign-in/.test(e instanceof Error ? e.message : "")) cachedToken = null;
      throw e;
    }
  },
};
