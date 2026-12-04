import { normaliseCin, parseCin, type CinInfo } from "@/lib/firm/cin";

/**
 * Company master data by CIN, from an MCA data provider.
 *
 * Provider today: Sandbox (sandbox.co.in) "MCA Company Master Data" (POST /mca/company/master-data/search, JWT
 * from POST /authenticate with x-api-key + x-api-secret). It is a paid API. Without SANDBOX_API_KEY and
 * SANDBOX_API_SECRET nothing is called and the result says so; the CIN is still decoded locally (state, year,
 * company type), which never invents a name or address.
 *
 * The success response layout is read defensively (several common field spellings) because it must be checked
 * against a real key before it is trusted. Anything not found stays blank.
 */

export interface McaDirector {
  din: string;
  name: string;
  designation: string;
  appointedOn: string;
}

export interface McaCompany {
  cin: string;
  name: string;
  status: string;
  roc: string;
  category: string;
  subCategory: string;
  companyClass: string;
  incorporatedOn: string;
  registeredAddress: string;
  email: string;
  authorisedCapitalInr: number | null;
  paidUpCapitalInr: number | null;
  lastAgmDate: string;
  lastBalanceSheetDate: string;
  directors: McaDirector[];
}

export type McaLookup =
  | { connected: true; ok: true; company: McaCompany; decoded: CinInfo | null }
  | { connected: true; ok: false; error: string; decoded: CinInfo | null }
  | { connected: false; decoded: CinInfo | null; needs: string };

export function mcaConfigured(): boolean {
  return Boolean(process.env.SANDBOX_API_KEY?.trim() && process.env.SANDBOX_API_SECRET?.trim());
}

const HOST = () => (process.env.SANDBOX_API_HOST?.trim() || "https://api.sandbox.co.in").replace(/\/+$/, "");

let cachedToken: { token: string; until: number } | null = null;

async function sandboxToken(signal: AbortSignal): Promise<string> {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.token;
  const r = await fetch(`${HOST()}/authenticate`, {
    method: "POST",
    signal,
    headers: {
      "x-api-key": process.env.SANDBOX_API_KEY!.trim(),
      "x-api-secret": process.env.SANDBOX_API_SECRET!.trim(),
      "x-api-version": process.env.SANDBOX_API_VERSION?.trim() || "1.0",
    },
  });
  if (!r.ok) throw new Error(`MCA provider sign-in failed (${r.status})`);
  const j = (await r.json()) as { access_token?: string; data?: { access_token?: string } };
  const token = j.access_token ?? j.data?.access_token;
  if (!token) throw new Error("MCA provider sign-in returned no token");
  // Sandbox tokens last 24 hours; refresh a little early.
  cachedToken = { token, until: Date.now() + 20 * 3600_000 };
  return token;
}

type Json = Record<string, unknown>;
const pick = (o: Json | undefined, ...keys: string[]): string => {
  if (!o) return "";
  for (const k of keys) {
    const v = o[k];
    if (v != null && String(v).trim() && String(v).trim() !== "-") return String(v).trim();
  }
  return "";
};
const money = (s: string): number | null => {
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return s && Number.isFinite(n) ? n : null;
};

/** Reads the provider's answer into our shape. Exported for tests. */
export function parseMasterData(cin: string, raw: unknown): McaCompany | null {
  const root = (raw ?? {}) as Json;
  const data = ((root.data as Json | undefined)?.company_master_data ?? root.data ?? root.company_master_data ?? root) as Json;
  const name = pick(data, "company_name", "companyName", "llp_name", "name");
  if (!name) return null;
  const list = (data.directors ?? data.signatories ?? data["directors/signatory_details"] ?? (root.data as Json | undefined)?.["directors/signatory_details"] ?? []) as unknown;
  const directors: McaDirector[] = Array.isArray(list)
    ? (list as Json[]).slice(0, 50).map((d) => ({
        din: pick(d, "din", "din/pan", "DIN", "din_pan"),
        name: pick(d, "name", "director_name", "full_name"),
        designation: pick(d, "designation", "role"),
        appointedOn: pick(d, "begin_date", "date_of_appointment", "appointment_date", "appointedOn"),
      })).filter((d) => d.name)
    : [];
  return {
    cin: pick(data, "cin", "CIN", "llpin") || cin,
    name,
    status: pick(data, "company_status", "company_status(for_efiling)", "status", "llp_status"),
    roc: pick(data, "roc_code", "roc", "registrar_of_companies"),
    category: pick(data, "company_category", "category"),
    subCategory: pick(data, "company_subcategory", "sub_category", "subCategory"),
    companyClass: pick(data, "class_of_company", "company_class", "class"),
    incorporatedOn: pick(data, "date_of_incorporation", "incorporation_date", "dateOfIncorporation"),
    registeredAddress: pick(data, "registered_address", "registeredAddress", "address"),
    email: pick(data, "email_id", "email", "emailId"),
    authorisedCapitalInr: money(pick(data, "authorised_capital(rs)", "authorised_capital", "authorisedCapital")),
    paidUpCapitalInr: money(pick(data, "paid_up_capital(rs)", "paid_up_capital", "paidUpCapital")),
    lastAgmDate: pick(data, "date_of_last_agm", "last_agm_date"),
    lastBalanceSheetDate: pick(data, "date_of_balance_sheet", "last_balance_sheet_date"),
    directors,
  };
}

export async function lookupCin(raw: string): Promise<McaLookup> {
  const cin = normaliseCin(raw);
  const decoded = parseCin(cin);
  if (!mcaConfigured()) {
    return {
      connected: false,
      decoded,
      needs: "Company details from MCA need an MCA data provider key (Sandbox: SANDBOX_API_KEY and SANDBOX_API_SECRET). Until then, fill the details in by hand.",
    };
  }
  const signal = AbortSignal.timeout(15_000);
  try {
    const token = await sandboxToken(signal);
    const r = await fetch(`${HOST()}/mca/company/master-data/search`, {
      method: "POST",
      signal,
      headers: {
        authorization: token,
        "x-api-key": process.env.SANDBOX_API_KEY!.trim(),
        "x-api-version": process.env.SANDBOX_API_VERSION?.trim() || "1.0",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        "@entity": "in.co.sandbox.kyc.mca.master_data.request",
        id: cin,
        consent: "Y",
        reason: "Preparing corporate secretarial documents for the company at its request",
      }),
    });
    const body = (await r.json().catch(() => ({}))) as Json;
    if (!r.ok) return { connected: true, ok: false, error: pick(body, "message") || `MCA lookup failed (${r.status})`, decoded };
    const company = parseMasterData(cin, body);
    if (!company) return { connected: true, ok: false, error: "MCA has no company for this CIN.", decoded };
    return { connected: true, ok: true, company, decoded };
  } catch (e) {
    if (/sign-in/.test(e instanceof Error ? e.message : "")) cachedToken = null;
    return { connected: true, ok: false, error: "MCA lookup is not responding. Try again, or fill the details in by hand.", decoded };
  }
}
