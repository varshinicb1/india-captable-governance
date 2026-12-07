import { emptyCompany, isoDate, money, type McaCharge, type McaCompany, type McaDirector } from "./types";

/**
 * Reads what a CA/CS copied from the MCA V3 "View Company / LLP Master Data" page (signed in to MCA as
 * themselves, which is free) and pasted into Stakethread. It is the only free, terms-safe way to get directors
 * and charges: the person fetches the page, we only read the text they give us.
 *
 * Browsers copy tables as tab-separated rows, so the parser prefers column headers when it finds them and falls
 * back to patterns (an 8-digit DIN, dates, amounts) otherwise. Anything it cannot read stays blank; the person
 * reviews every row before it touches a register. PANs are never kept (KMP rows keep name and designation).
 */

const LABELS: Array<[keyof McaCompany, RegExp]> = [
  ["cin", /^(cin|llpin|corporate identification number|cin\/llpin)\b/i],
  ["name", /^(company name|llp name|name of the company)$/i],
  ["roc", /^(roc( code| name)?|registrar of companies)$/i],
  ["incorporatedOn", /^date of (incorporation|registration)$/i],
  ["email", /^e-?mail( id| address)?$/i],
  ["registeredAddress", /^registered (office )?address$/i],
  ["listed", /^(whether )?listed( or not| in stock exchange\(s\)( \(y\/n\))?| status)?$/i],
  ["category", /^(company )?category( of (the )?company)?$/i],
  ["subCategory", /^(company )?sub-?category( of (the )?company)?$/i],
  ["companyClass", /^class of (the )?company$/i],
  ["activeCompliance", /^active compliance$/i],
  ["status", /^(company|llp) status\s*(\(for e-?filing\))?$/i],
  ["authorisedCapitalInr", /^authori[sz]ed capital( \(rs\.?\)| \(inr\))?$/i],
  ["paidUpCapitalInr", /^paid[- ]?up capital( \(rs\.?\)| \(inr\))?$/i],
  ["lastAgmDate", /^date of (the )?last agm$/i],
  ["lastBalanceSheetDate", /^date of (the )?(latest )?balance sheet$/i],
];

const DATE_RE = /\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s-][A-Za-z]{3}[A-Za-z]*[\s-,]+\d{4})\b/g;
const DESIG_RE = /(managing director|whole[- ]?time director|additional director|nominee director|independent director|alternate director|designated partner|director|company secretary|chief financial officer|chief executive officer|manager|cfo|ceo|\bcs\b|partner)/i;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/;

const cellsOf = (line: string) => line.split(/\t| {2,}|\s\|\s/).map((c) => c.trim());
const isDate = (s: string) => Boolean(isoDate(s));
const isNameLike = (s: string) => /^[A-Za-z][A-Za-z .'&()-]{1,120}$/.test(s) && !DESIG_RE.test(s) && !/^(open|closed|satisfied|modified|yes|no|y|n)$/i.test(s);

type Section = "master" | "directors" | "charges" | "other";

function sectionOf(line: string): Section | null {
  const l = line.toLowerCase();
  if (/^(director|signatory|directors\/signatory|director\/signatory|designated partner)s?\b.*(detail|signator)/.test(l) || /^directors?\/?signator/.test(l)) return "directors";
  if (/^(index of )?charges?( detail[s]?| registered)?$/.test(l) || /^charges? detail/.test(l)) return "charges";
  if (/^(company|llp) (master )?(data|detail|information)/.test(l)) return "master";
  if (/^(llp partners|shareholding|filing|previous names|struck off|annual return)/.test(l)) return "other";
  return null;
}

/** Maps header cells to column roles for a director or charge table. */
function headerRoles(cells: string[], kind: "directors" | "charges"): Record<string, number> | null {
  const roles: Record<string, number> = {};
  cells.forEach((c, i) => {
    const l = c.toLowerCase();
    if (kind === "directors") {
      if (/\bdin\b|\bpan\b|identification/.test(l) && roles.din == null) roles.din = i;
      else if (/^(full )?name/.test(l)) roles.name = i;
      else if (/designation|role/.test(l)) roles.designation = i;
      else if (/appointment|begin|joining/.test(l)) roles.appointedOn = i;
      else if (/cessation|end date|ceased/.test(l)) roles.ceasedOn = i;
    } else {
      if (/charge ?id/.test(l)) roles.chargeId = i;
      else if (/^srn$|s\.? ?no|address/.test(l)) return;
      else if (/holder|lender|in favour/.test(l)) roles.holder = i;
      else if (/creation|created/.test(l)) roles.createdOn = i;
      else if (/modif/.test(l)) roles.modifiedOn = i;
      else if (/satisf/.test(l)) roles.satisfiedOn = i;
      else if (/amount/.test(l)) roles.amountInr = i;
      else if (/status/.test(l)) roles.status = i;
    }
  });
  const need = kind === "directors" ? ["name"] : ["holder"];
  return need.every((k) => roles[k] != null) && Object.keys(roles).length >= 3 ? roles : null;
}

function directorFromCells(cells: string[], roles: Record<string, number> | null): McaDirector | null {
  if (roles) {
    const get = (k: string) => (roles[k] != null ? cells[roles[k]] ?? "" : "");
    const name = get("name");
    if (!name || !isNameLike(name)) return null;
    const id = get("din").replace(/\s/g, "");
    return {
      din: /^\d{8}$/.test(id) ? id : "",
      name: tidyName(name),
      designation: get("designation"),
      appointedOn: isoDate(get("appointedOn")),
      ceasedOn: isoDate(get("ceasedOn")),
    };
  }
  const joined = cells.join("  ");
  const din = /(?<!\d)(\d{8})(?!\d)/.exec(joined)?.[1] ?? "";
  const hasPan = PAN_RE.test(joined);
  const desig = DESIG_RE.exec(joined)?.[1] ?? "";
  if (!din && !(hasPan && desig)) return null;
  const dates = [...joined.matchAll(DATE_RE)].map((m) => isoDate(m[1] ?? "")).filter(Boolean);
  let name = cells.find((c) => isNameLike(c) && !PAN_RE.test(c)) ?? "";
  if (!name) {
    // One line without tabs: "01234567 MEERA RAO Director 01/04/2025"
    const m = new RegExp(`(?:\\d{8}|[A-Z]{5}\\d{4}[A-Z])\\s+(.+?)\\s+${DESIG_RE.source}`, "i").exec(joined);
    name = m?.[1]?.trim() ?? "";
  }
  if (!name || !isNameLike(name)) return null;
  return { din, name: tidyName(name), designation: desig, appointedOn: dates[0] ?? "", ceasedOn: dates[1] ?? "" };
}

function chargeFromCells(cells: string[], roles: Record<string, number> | null): McaCharge | null {
  if (roles) {
    const get = (k: string) => (roles[k] != null ? cells[roles[k]] ?? "" : "");
    const holder = get("holder");
    if (!holder || /holder|lender/i.test(holder)) return null;
    return {
      chargeId: get("chargeId").replace(/\D/g, ""),
      holder,
      amountInr: money(get("amountInr")),
      createdOn: isoDate(get("createdOn")),
      modifiedOn: isoDate(get("modifiedOn")),
      satisfiedOn: isoDate(get("satisfiedOn")),
      status: get("status"),
    };
  }
  const joined = cells.join("  ");
  const dates = [...joined.matchAll(DATE_RE)].map((m) => isoDate(m[1] ?? "")).filter(Boolean);
  if (dates.length === 0) return null;
  const id = cells.find((c) => /^\d{5,12}$/.test(c)) ?? "";
  const holder = cells.filter((c) => /[A-Za-z]{3,}/.test(c) && !isDate(c) && !/^(open|closed|satisfied|modified)$/i.test(c)).sort((a, b) => b.length - a.length)[0] ?? "";
  const amountCell = cells.find((c) => /^(rs\.?\s*|₹\s*)?[\d,]+(\.\d+)?$/i.test(c) && c.replace(/\D/g, "") !== id && !isDate(c)) ?? "";
  const status = /\b(open|closed|satisfied|modified)\b/i.exec(joined)?.[1] ?? "";
  if (!holder) return null;
  return { chargeId: id, holder, amountInr: money(amountCell), createdOn: dates[0] ?? "", modifiedOn: "", satisfiedOn: /satisf|closed/i.test(status) ? dates[dates.length - 1] ?? "" : "", status };
}

const tidyName = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s.'-])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());

export interface PasteResult {
  company: McaCompany;
  /** Lines we recognised, so the screen can say "read 14 fields, 3 directors, 1 charge". */
  found: { fields: number; directors: number; charges: number };
}

export function parseMcaPaste(text: string, cinHint = ""): PasteResult {
  const company = emptyCompany(cinHint.toUpperCase());
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/ /g, " ").trimEnd()).filter((l) => l.trim());
  let section: Section = "master";
  let roles: Record<string, number> | null = null;
  let fields = 0;
  const seenDin = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const s = sectionOf(line);
    if (s) {
      section = s;
      roles = null;
      continue;
    }
    const cells = cellsOf(lines[i]!).filter((c, idx, arr) => c || idx < arr.length - 1);

    if (section === "directors" || section === "charges") {
      const h = headerRoles(cells, section);
      if (h) {
        roles = h;
        continue;
      }
      if (section === "directors") {
        const d = directorFromCells(cells, roles);
        if (d && !(d.din && seenDin.has(d.din))) {
          if (d.din) seenDin.add(d.din);
          if (company.directors.length < 60) company.directors.push(d);
        }
      } else {
        const c = chargeFromCells(cells, roles);
        if (c && company.charges.length < 100) company.charges.push(c);
      }
      continue;
    }

    // Master section: "Label<TAB>Value" or "Label" then "Value" on the next line.
    const label = cells[0]?.replace(/[:*]+$/, "").trim() ?? "";
    const hit = LABELS.find(([, re]) => re.test(label));
    if (hit) {
      let value = cells.slice(1).find((c) => c) ?? "";
      const next = lines[i + 1];
      if (!value && next !== undefined && !LABELS.some(([, re]) => re.test(cellsOf(next)[0]?.replace(/[:*]+$/, "") ?? "")) && !sectionOf(next.trim())) {
        value = next.trim();
        i++;
      }
      if (!value) continue;
      const k = hit[0];
      if (k === "authorisedCapitalInr" || k === "paidUpCapitalInr") company[k] = money(value);
      else if (k === "incorporatedOn" || k === "lastAgmDate" || k === "lastBalanceSheetDate") company[k] = isoDate(value);
      else if (k === "cin") company.cin = value.toUpperCase().replace(/\s/g, "");
      else (company as unknown as Record<string, string>)[k] = value;
      fields++;
      continue;
    }
    // A director row pasted without its section title still has a DIN.
    const d = /(?<!\d)\d{8}(?!\d)/.test(line) && DESIG_RE.test(line) ? directorFromCells(cells, null) : null;
    if (d && !seenDin.has(d.din)) {
      seenDin.add(d.din);
      company.directors.push(d);
    }
  }
  return { company, found: { fields, directors: company.directors.length, charges: company.charges.length } };
}
