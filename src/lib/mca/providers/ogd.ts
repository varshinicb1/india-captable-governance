import { emptyCompany, isoDate, money, pick, type Json, type McaCompany, type McaProvider } from "../types";

/**
 * MCA "Company Master Data" on the Open Government Data platform (data.gov.in), published by the Ministry of
 * Corporate Affairs under the Government Open Data Licence - India. Free: needs only a data.gov.in API key
 * (sign up at data.gov.in, My Account > API key) in DATA_GOV_IN_API_KEY. We use the API, never the website
 * (its robots.txt disallows crawling). Master data only: no directors, charges or filings.
 *
 * Resource id from the catalogue "Registrars of Companies (RoC)-wise Company Master Data"; override with
 * DATA_GOV_IN_MCA_RESOURCE if MCA republishes it under a new id.
 */
export const OGD_RESOURCE = "4dbe5667-7b6b-41d7-82af-211562424d9a";

const key = () => process.env.DATA_GOV_IN_API_KEY?.trim() ?? "";
const resource = () => (process.env.DATA_GOV_IN_MCA_RESOURCE?.trim() || OGD_RESOURCE).replace(/[^0-9a-f-]/gi, "");

/** Reads one OGD record into our shape. Exported for tests. */
export function parseOgdRecord(cin: string, rec: Json): McaCompany | null {
  const name = pick(rec, "CompanyName", "company_name");
  if (!name) return null;
  return {
    ...emptyCompany(cin),
    cin: (pick(rec, "CIN", "corporate_identification_number") || cin).toUpperCase(),
    name,
    status: pick(rec, "CompanyStatus", "company_status"),
    roc: pick(rec, "CompanyROCcode", "registrar_of_companies", "company_roc_code"),
    category: pick(rec, "CompanyCategory", "company_category"),
    subCategory: pick(rec, "CompanySubCategory", "company_sub_category"),
    companyClass: pick(rec, "CompanyClass", "company_class"),
    incorporatedOn: isoDate(pick(rec, "CompanyRegistrationdate_date", "date_of_registration", "company_registration_date")),
    registeredAddress: pick(rec, "Registered_Office_Address", "registered_office_address"),
    listed: pick(rec, "Listingstatus", "listing_status"),
    nicCode: pick(rec, "nic_code", "NIC_code"),
    industry: pick(rec, "CompanyIndustrialClassification", "company_industrial_classification"),
    authorisedCapitalInr: money(pick(rec, "AuthorizedCapital", "authorized_capital")),
    paidUpCapitalInr: money(pick(rec, "PaidupCapital", "paidup_capital")),
  };
}

export const ogdProvider: McaProvider = {
  id: "ogd",
  label: "MCA Company Master Data (data.gov.in)",
  free: true,
  covers: ["master"],
  configured: () => Boolean(key()),
  async fetch(cin, signal) {
    const u = new URL(`https://api.data.gov.in/resource/${resource()}`);
    u.searchParams.set("api-key", key());
    u.searchParams.set("format", "json");
    u.searchParams.set("limit", "1");
    u.searchParams.set("filters[CIN]", cin);
    const r = await fetch(u, { signal, headers: { accept: "application/json" } });
    if (r.status === 401 || r.status === 403) throw new Error("data.gov.in refused the API key");
    if (!r.ok) throw new Error(`data.gov.in answered ${r.status}`);
    const body = (await r.json()) as Json;
    const records = Array.isArray(body.records) ? (body.records as Json[]) : [];
    const rec = records.find((x) => pick(x, "CIN").toUpperCase() === cin) ?? null;
    if (!rec) return null;
    const company = parseOgdRecord(cin, rec);
    if (!company) return null;
    // "updated_date" is when MCA last refreshed the dataset; the register itself can be newer.
    const asOf = isoDate(pick(body, "updated_date", "updated").slice(0, 10)) || "";
    return { company, asOf };
  },
};
