import crypto from "node:crypto";
import { and, eq, like, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { renderDraft, type DraftInputs } from "@/lib/drafts";
import { encryptOptionalField } from "@/lib/security/crypto";
import { appendAuditEntry, dropAuditStartupForeignKey } from "@/lib/security/audit-chain";
import { creationEvent, recordEvents, upsertStakeholders } from "@/lib/registers/ledger";
import { ensureOpsTenancy } from "@/lib/access/ops-guard";
import { getCompanyFilings } from "@/lib/filings/queue";

/**
 * Sample companies for first-time users.
 *
 * Every new organisation gets its own freshly randomised sample company (a founder) or three sample
 * clients (a CA/CS practice), created inside that organisation only. Nothing is shared with other
 * users and nothing points at the built-in demo companies. Everything is labelled "(Sample)" and
 * can be removed in one click.
 *
 * Each company lives in both halves of the app:
 *  - the equity side (startups, instruments, ledger, stakeholders, documents, drafts), and
 *  - the operations side (letterhead, people, money, invoices, board meetings, deadlines),
 * with the ops id derived from the startup slug (`ops-<slug>`), so the tour can open both.
 *
 * Inserts are batched (about 15 queries per company) to stay well inside the Workers free plan's
 * 50 subrequests per request.
 */

export const SAMPLE_SLUG_PREFIX = "sample-";
export const SAMPLE_LABEL = "(Sample)";
export const opsIdForSample = (slug: string) => `ops-${slug}`;

const pick = <T>(xs: readonly T[]): T => xs[crypto.randomInt(xs.length)]!;
const between = (lo: number, hi: number) => lo + crypto.randomInt(hi - lo + 1);
const roundTo = (n: number, step: number) => Math.round(n / step) * step;

function shuffle<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// "Kaveri" is left out: the seeded demo company is Kaveri Agritech, and the cross-tenant sweep test
// (tenant-sweep-deep) flags any response that mentions it, so a random sample name made it flaky.
const NAME_STEMS = [
  "Neelgiri", "Tarang", "Saptami", "Kesar", "Vayu", "Ambar", "Indus", "Prakriti", "Megh", "Sindhu", "Arka",
  "Chakra", "Godavari", "Tulsi", "Akash", "Nakshatra", "Varuna", "Mitti", "Shakti", "Prism", "Lotus", "Banyan",
] as const;

const SECTORS = [
  { suffix: "Robotics", sector: "Deep tech", nic: "28299", product: "warehouse robots" },
  { suffix: "Health", sector: "Healthtech", nic: "86909", product: "home diagnostics" },
  { suffix: "Foods", sector: "D2C food", nic: "10799", product: "millet snacks" },
  { suffix: "Mobility", sector: "EV mobility", nic: "29102", product: "EV fleet leasing" },
  { suffix: "Finserv", sector: "Fintech", nic: "66190", product: "MSME credit" },
  { suffix: "Energy", sector: "Climate", nic: "35105", product: "rooftop solar" },
  { suffix: "Analytics", sector: "B2B SaaS", nic: "62013", product: "retail analytics" },
  { suffix: "Learning", sector: "Edtech", nic: "85499", product: "vernacular courses" },
] as const;

const PLACES = [
  { city: "Bengaluru", state: "Karnataka", code: "KA", gst: "29", area: "Koramangala, Bengaluru 560034" },
  { city: "Mumbai", state: "Maharashtra", code: "MH", gst: "27", area: "Andheri East, Mumbai 400069" },
  { city: "Pune", state: "Maharashtra", code: "MH", gst: "27", area: "Baner, Pune 411045" },
  { city: "Hyderabad", state: "Telangana", code: "TG", gst: "36", area: "Madhapur, Hyderabad 500081" },
  { city: "Chennai", state: "Tamil Nadu", code: "TN", gst: "33", area: "Guindy, Chennai 600032" },
  { city: "New Delhi", state: "Delhi", code: "DL", gst: "07", area: "Okhla Phase III, New Delhi 110020" },
  { city: "Gurugram", state: "Haryana", code: "HR", gst: "06", area: "Sector 44, Gurugram 122003" },
  { city: "Ahmedabad", state: "Gujarat", code: "GJ", gst: "24", area: "Prahlad Nagar, Ahmedabad 380015" },
  { city: "Kochi", state: "Kerala", code: "KL", gst: "32", area: "Kakkanad, Kochi 682030" },
] as const;

const FIRST = [
  "Aarav", "Ishita", "Kabir", "Meera", "Rohan", "Ananya", "Vikram", "Priya", "Arjun", "Sneha", "Nikhil", "Divya",
  "Karthik", "Pooja", "Siddharth", "Lakshmi", "Farhan", "Neha", "Rahul", "Tanvi", "Aditya", "Zoya", "Harsh", "Riya",
] as const;
const LAST = [
  "Sharma", "Iyer", "Reddy", "Patel", "Nair", "Menon", "Gupta", "Kulkarni", "Banerjee", "Rao", "Shah", "Khan",
  "Pillai", "Joshi", "Verma", "Das", "Hegde", "Chatterjee", "Mehta", "Bose",
] as const;
const FUND_A = ["Deccan", "Western Ghats", "Konkan", "Ganga", "Satpura", "Malabar", "Aravalli", "Coromandel"] as const;
const FUND_B = ["Angels", "Seed Fund", "Ventures", "Capital", "Growth Partners"] as const;
const CUSTOMERS = ["Bharat Retail Pvt Ltd", "Sahyadri Hospitals", "Urban Kirana Co", "Monsoon Logistics", "Pragati Foods", "Zenith Mills"] as const;

export type SampleStage = "new" | "seed" | "series_a";

interface SamplePlan {
  slug: string;
  name: string;
  stage: SampleStage;
  sector: (typeof SECTORS)[number];
  place: (typeof PLACES)[number];
  year: number;
  incorporated: string;
  founders: [string, string];
  team: string[];
  investor: string;
  seriesA: string;
  cin: string;
  gstin: string;
}

function personName(used: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const n = `${pick(FIRST)} ${pick(LAST)}`;
    if (!used.has(n)) {
      used.add(n);
      return n;
    }
  }
  return `${pick(FIRST)} ${pick(LAST)} ${used.size}`;
}

export function planSample(stage: SampleStage, avoidNames: Set<string> = new Set()): SamplePlan {
  let stem: string = pick(NAME_STEMS);
  const sector = pick(SECTORS);
  for (let i = 0; i < 20 && avoidNames.has(stem); i++) stem = pick(NAME_STEMS);
  avoidNames.add(stem);
  const place = pick(PLACES);
  const thisYear = new Date().getFullYear();
  // A "new" company was incorporated about 5-6 weeks ago, so its first-board-meeting deadline has just passed.
  const incorporated =
    stage === "new"
      ? iso(addDays(new Date(), -between(35, 45)))
      : `${stage === "seed" ? between(thisYear - 3, thisYear - 2) : between(thisYear - 5, thisYear - 4)}-${String(between(4, 9)).padStart(2, "0")}-${String(between(1, 28)).padStart(2, "0")}`;
  const year = Number(incorporated.slice(0, 4));
  const used = new Set<string>();
  const founders: [string, string] = [personName(used), personName(used)];
  const team = [personName(used), personName(used), personName(used), personName(used)];
  const name = `${stem} ${sector.suffix} Pvt Ltd ${SAMPLE_LABEL}`;
  const slug = `${SAMPLE_SLUG_PREFIX}${stem.toLowerCase()}-${sector.suffix.toLowerCase()}-${crypto.randomBytes(2).toString("hex")}`;
  const panish = `AA${String.fromCharCode(65 + crypto.randomInt(26))}C${stem[0]}${between(1000, 9999)}${String.fromCharCode(65 + crypto.randomInt(26))}`;
  return {
    slug,
    name,
    stage,
    sector,
    place,
    year,
    incorporated,
    founders,
    team,
    investor: `${pick(FUND_A)} ${pick(FUND_B)}`,
    seriesA: `${pick(FUND_A)} ${pick(FUND_B)} Fund I`,
    cin: `U${sector.nic}${place.code}${year}PTC${between(100000, 999999)}`,
    gstin: `${place.gst}${panish}1Z${between(1, 9)}`,
  };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** The next calendar date with this day-of-month, today included. */
function nextDayOfMonth(day: number, from = new Date()): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), day));
  if (d.getTime() < Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())) d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

type Inst = Omit<typeof schema.instruments.$inferInsert, "startupId">;

function buildInstruments(p: SamplePlan): Inst[] {
  const [f1, f2] = p.founders;
  const incorp = p.incorporated;
  const f1Shares = roundTo(between(5_000, 6_500) * 1000, 10_000);
  const f2Shares = roundTo(between(3_000, 4_500) * 1000, 10_000);
  const out: Inst[] = [
    { holder: f1, holderType: "founder", kind: "equity", series: "Equity", shares: f1Shares, vestedShares: f1Shares, issueDate: incorp },
    { holder: f2, holderType: "founder", kind: "equity", series: "Equity", shares: f2Shares, vestedShares: f2Shares, issueDate: incorp },
  ];
  if (p.stage === "new") return out;

  const poolYear = p.year + 1;
  const poolSize = roundTo((f1Shares + f2Shares) * 0.1, 10_000);
  const g1 = roundTo(poolSize * 0.18, 1000);
  const g2 = roundTo(poolSize * 0.12, 1000);
  out.push(
    { holder: "ESOP Pool (Unallocated)", holderType: "pool", kind: "esop_pool", series: `ESOP ${poolYear}`, shares: poolSize - g1 - g2, vestedShares: 0 },
    { holder: p.team[0]!, holderType: "employee", kind: "esop_grant", series: `ESOP ${poolYear}`, shares: g1, vestedShares: roundTo(g1 * 0.5, 100), strikeInr: 10, issueDate: `${poolYear}-07-01` },
    { holder: p.team[1]!, holderType: "employee", kind: "esop_grant", series: `ESOP ${poolYear}`, shares: g2, vestedShares: roundTo(g2 * 0.25, 100), strikeInr: 10, issueDate: `${poolYear + 1}-01-15` },
  );
  const seedPrice = between(18, 40);
  const seedShares = roundTo(between(900, 1600) * 1000, 10_000);
  out.push({
    holder: p.investor,
    holderType: "investor",
    kind: "ccps",
    series: "Seed CCPS",
    shares: seedShares,
    vestedShares: seedShares,
    investedInr: seedShares * seedPrice,
    conversionRatio: 1,
    liqMultiple: 1,
    seniority: 1,
    issueDate: `${p.year + 1}-${String(between(1, 12)).padStart(2, "0")}-10`,
  });
  if (p.stage === "series_a") {
    const aPrice = seedPrice * between(3, 5);
    const aShares = roundTo(between(1_200, 2_000) * 1000, 10_000);
    out.push({
      holder: p.seriesA,
      holderType: "investor",
      kind: "ccps",
      series: "Series A CCPS",
      shares: aShares,
      vestedShares: aShares,
      investedInr: aShares * aPrice,
      conversionRatio: 1,
      liqMultiple: 1,
      seniority: 2,
      issueDate: `${p.year + 3}-${String(between(1, 12)).padStart(2, "0")}-05`,
    });
  } else {
    // A small angel allotment last week, so there is a live PAS-3 to learn from (due 15 days after a private placement).
    const angelShares = roundTo(between(40, 120) * 1000, 1000);
    out.push({
      holder: `${pick(FIRST)} ${pick(LAST)}`,
      holderType: "investor",
      kind: "equity",
      series: "Equity",
      shares: angelShares,
      vestedShares: angelShares,
      investedInr: angelShares * seedPrice * 2,
      issueDate: iso(addDays(new Date(), -between(4, 8))),
    });
  }
  return out;
}

const STAGE_LABEL: Record<SampleStage, string> = { new: "Just incorporated", seed: "Seed", series_a: "Series A" };

function nextActionFor(stage: SampleStage) {
  if (stage === "new") return "File INC-20A (commencement of business) and hold the first board meeting";
  if (stage === "seed") return "Raise the next round: model dilution and prepare the board notice";
  return "Close the annual filings and refresh the ESOP pool before hiring";
}

function summaryFor(p: SamplePlan) {
  return `Sample ${p.sector.sector.toLowerCase()} company selling ${p.sector.product} from ${p.place.city}. Made up for your tour: edit or delete anything.`;
}

/** Statutory calendar for an Indian private company, dated around today, with one item already late. */
function buildDeadlines(p: SamplePlan, opsId: string) {
  const today = new Date();
  const items: [string, string, string, Date, string, "upcoming" | "due_soon" | "filed"][] = [
    ["TDS deposit for last month's salaries and vendor bills", "Income Tax India", "Monthly (7th)", nextDayOfMonth(7), "1.5% interest a month + ₹200/day late fee on the return", "due_soon"],
    ["GSTR-1 (sales invoices)", "GSTN", "Monthly (11th)", nextDayOfMonth(11), "₹50/day late fee", "upcoming"],
    ["PF and ESIC challan", "EPFO / ESIC", "Monthly (15th)", nextDayOfMonth(15), "12% a year interest + damages", "upcoming"],
    ["GSTR-3B (pay GST)", "GSTN", "Monthly (20th)", nextDayOfMonth(20), "₹50/day late fee + 18% interest", "upcoming"],
  ];
  if (p.stage === "new") {
    items.push(
      ["INC-20A: declare commencement of business (within 180 days of incorporation)", "MCA / ROC", "One-time", addDays(new Date(p.incorporated), 180), "₹50,000 on the company + ₹1,000/day on directors", "upcoming"],
      ["First board meeting (within 30 days of incorporation) and appoint first auditor", "MCA / ROC", "One-time", addDays(new Date(p.incorporated), 30), "₹25,000 on the company + ₹5,000 on each officer", "due_soon"],
    );
  } else {
    items.push(
      ["MGT-7A annual return (within 60 days of the AGM)", "MCA / ROC", "Annual", addDays(today, -between(3, 9)), "₹100/day per form, no upper limit", "due_soon"],
      ["AOC-4 financial statements (within 30 days of the AGM)", "MCA / ROC", "Annual", addDays(today, -between(25, 35)), "₹100/day per form", "filed"],
      ["Next board meeting (gap must stay within 120 days)", "MCA / ROC", "Quarterly", addDays(today, between(12, 30)), "₹25,000 on the company + ₹5,000 on each officer", "upcoming"],
    );
  }
  return items.map(([title, authority, frequency, due, penalty, status]) => ({
    id: `cal_${crypto.randomBytes(5).toString("hex")}`,
    companyId: opsId,
    title,
    authority,
    frequency,
    dueDate: iso(due),
    penalty,
    status,
  }));
}

export interface SeededSample {
  slug: string;
  name: string;
  opsCompanyId: string;
  stage: SampleStage;
}

/** Creates one sample company inside `firmId`. */
export async function seedSampleCompany(params: {
  firmId: string;
  stage: SampleStage;
  actor: string;
  avoidNames?: Set<string>;
}): Promise<SeededSample> {
  const db = await getDb();
  const p = planSample(params.stage, params.avoidNames);
  const [f1, f2] = p.founders;
  const day = 86_400_000;
  const now = Date.now();

  // ---- Equity side ----
  const authorised = p.stage === "new" ? 1_000_000 : 20_000_000;
  const [st] = await db
    .insert(schema.startups)
    .values({
      firmId: params.firmId,
      slug: p.slug,
      name: p.name,
      cin: p.cin,
      sector: p.sector.sector,
      city: p.place.city,
      state: p.place.state,
      stage: STAGE_LABEL[p.stage],
      incorporationYear: p.year,
      authorisedShares: authorised,
      latestValuationInr: p.stage === "new" ? 1_000_000 : p.stage === "seed" ? between(15, 40) * 10_000_000 : between(80, 200) * 10_000_000,
      founderName: f1,
      summary: summaryFor(p),
      nextAction: nextActionFor(p.stage),
    })
    .returning();
  const startupId = st!.id;

  // New companies start with 10,000 shares each at ₹10 (₹1 lakh paid-up), the usual minimum.
  const insts = (p.stage === "new"
    ? buildInstruments(p).map((i) => ({ ...i, shares: i.holder === f1 ? 6_000 : 4_000, vestedShares: i.holder === f1 ? 6_000 : 4_000 }))
    : buildInstruments(p)
  ).map((i) => {
    const id = crypto.randomUUID();
    return { ...i, id, startupId, notes: encryptOptionalField(i.notes ?? null, startupId, id) };
  });
  const inserted = await db.insert(schema.instruments).values(insts).returning();
  await recordEvents(db, inserted.map((i) => creationEvent(i, "seed", { fallbackDate: `${p.year}-04-01` })));
  await upsertStakeholders(
    db,
    startupId,
    inserted
      .filter((i) => i.kind !== "esop_pool")
      .map((i) => ({
        name: i.holder,
        holderType: i.holderType,
        category: /fund|capital|partners|ventures|angels\b|seed fund/i.test(i.holder) ? "body_corporate" : "individual",
        email: i.holderType === "founder" ? `${i.holder.split(" ")[0]!.toLowerCase()}@example.com` : null,
        // Founders have full details; investors are partly complete so the "missing details" view has something to show.
        address: i.holderType === "founder" ? `${p.place.area}, ${p.place.state}` : null,
        nationality: "India",
        residentStatus: "resident",
        fatherOrSpouseName: i.holderType === "founder" ? "On file" : null,
      })),
  );

  await db.insert(schema.documents).values(
    [
      ["Memorandum and Articles of Association", "Constitutional", "Sample · 1.1 MB", "Your company's rulebook: what it may do (MoA) and how it is run (AoA)."],
      ["Certificate of Incorporation", "Constitutional", "Sample · 220 KB", `Issued by the Registrar of Companies with your CIN ${p.cin}.`],
      ["Board minutes register", "Secretarial", "Sample · 540 KB", "Signed minutes of every board meeting, kept at the registered office."],
      ...(p.stage === "new"
        ? []
        : ([
            ["Shareholders' agreement", "Investor", "Sample · 2.0 MB", `Signed with ${p.investor}: board seat, vetoes and information rights.`],
            ["ESOP scheme and grant letters", "Equity", "Sample · 640 KB", "Approved by special resolution; grants vest over four years with a one-year cliff."],
          ] as const)),
    ].map(([name, category, sizeLabel, description]) => ({ startupId, name, category, sizeLabel, description })),
  );

  const meetingDate = iso(addDays(new Date(), between(9, 20)));
  const draftInputs: DraftInputs = {
    companyName: p.name,
    cin: p.cin,
    meetingDate,
    meetingTime: "11:00 IST",
    venue: `Registered office, ${p.place.area} / video conference`,
    chair: f1,
    agenda:
      p.stage === "new"
        ? "Note the Certificate of Incorporation\nAppoint the first statutory auditor\nOpen the company bank account\nIssue share certificates to subscribers"
        : "Review last quarter's accounts\nApprove ESOP grants to new hires\nApprove the term sheet for the next round\nNote compliance status",
    instrument: p.stage === "new" ? "Equity shares" : "Series A CCPS",
    sharesOrAmount: p.stage === "new" ? "10,000 equity shares (₹1,00,000)" : "1,000,000 CCPS",
    allottee: p.stage === "new" ? `${f1} and ${f2}` : p.seriesA,
    issuePrice: p.stage === "new" ? "₹10.00 (face value)" : "₹120.00",
    signatory: `${f1}, Director`,
  };
  const rendered = renderDraft("board_notice", draftInputs);
  await db.insert(schema.drafts).values({
    startupId,
    type: "board_notice",
    title: rendered.title,
    inputs: draftInputs as unknown as Record<string, string>,
    body: rendered.body,
    generator: "local-template",
    status: "draft",
  });

  // Older allotments in a sample company would show as months overdue, which teaches the wrong thing.
  // Record them as filed (with a sample SRN) and leave only packs that are still in time open.
  const today = iso(new Date());
  const { packs } = await getCompanyFilings(st!, today);
  const done = packs.filter((pk) => pk.dueDate && pk.dueDate < today && pk.status !== "filed");
  if (done.length > 0) {
    await db.insert(schema.filingStatuses).values(
      done.map((pk) => ({
        startupId,
        packKey: pk.key,
        form: pk.form,
        status: "filed",
        srn: `F${between(10_000_000, 99_999_999)}`,
        filedOn: pk.dueDate,
        reviewer: "Sample CS",
        updatedBy: params.actor,
      })),
    );
  }

  // ---- Operations side ----
  await ensureOpsTenancy();
  const opsId = opsIdForSample(p.slug);
  const nowIso = new Date().toISOString();
  const stemName = p.name.replace(` ${SAMPLE_LABEL}`, "");
  await db.execute(sql`
    INSERT INTO "company_letterheads" (
      "id", "domain", "jurisdiction", "currency", "company_name", "tagline", "cin", "gstin", "registered_address",
      "email", "phone", "website", "logo_data_url", "accent_color", "template_style",
      "watermark_enabled", "watermark_text", "watermark_opacity",
      "signatory_name", "signatory_title", "footer_note", "updated_at", "firm_id", "startup_id"
    ) VALUES (
      ${opsId}, '', 'IN', 'INR', ${p.name}, 'Private Limited Company', ${p.cin}, ${p.gstin},
      ${`${p.place.area}, ${p.place.state}, India`}, '', '', '', NULL, '#1b2733', 'executive',
      true, ${stemName.toUpperCase().slice(0, 28)}, 0.06, ${f1}, 'Director', ${"Sample company · Companies Act, 2013"},
      ${nowIso}, ${params.firmId}::uuid, ${startupId}::uuid
    )
  `);

  const departments = ["Engineering", "Sales", "Operations", "Finance"];
  const designations = ["Senior Engineer", "Sales Lead", "Operations Manager", "Accounts Executive"];
  const employees = p.team.slice(0, p.stage === "new" ? 2 : 4).map((n, idx) => ({
    id: `emp_${crypto.randomBytes(5).toString("hex")}`,
    code: `${stemName.slice(0, 3).toUpperCase()}-${String(idx + 1).padStart(3, "0")}`,
    name: n,
    email: `${n.split(" ")[0]!.toLowerCase()}@example.com`,
    dept: departments[idx]!,
    title: designations[idx]!,
    ctc: roundTo(between(6, 28) * 100_000, 50_000),
    esop: idx < 2 && p.stage !== "new" ? Math.round(inserted.find((i) => i.holder === n)?.shares ?? 0) : 0,
    join: iso(addDays(new Date(), -between(60, 900))),
    status: idx === 3 ? "onboarding" : "active",
  }));
  await db.execute(sql`
    INSERT INTO "hr_employees" ("id","company_id","employee_code","full_name","email","department","designation","portal_role","annual_ctc_inr","esop_options","joining_date","status")
    VALUES ${sql.join(
      employees.map((e) => sql`(${e.id}, ${opsId}, ${e.code}, ${e.name}, ${e.email}, ${e.dept}, ${e.title}, 'Employee', ${e.ctc}, ${e.esop}, ${e.join}, ${e.status})`),
      sql`, `,
    )}
  `);

  const customers = shuffle(CUSTOMERS);
  const payroll = Math.round(employees.reduce((s, e) => s + e.ctc, 0) / 12);
  const tx: [string, string, string, string, number, number][] = [
    ["pay_in", "Customer receipt", customers[0]!, `${p.sector.product} order`, roundTo(between(4, 18) * 100_000, 1000), 15],
    ["pay_in", "Customer receipt", customers[1]!, "Annual contract, first instalment", roundTo(between(2, 9) * 100_000, 1000), 30],
    ["pay_out", "Salaries", "Team payroll", "Net salaries for last month", payroll, 3],
    ["pay_out", "Rent", `${p.place.city} office landlord`, "Office rent", roundTo(between(60, 180) * 1000, 1000), 5],
    ["pay_out", "Cloud & software", "Cloud hosting", "Servers and tools", roundTo(between(25, 90) * 1000, 1000), 9],
  ];
  if (p.stage !== "new") tx.push(["pay_in", "Equity funding", p.investor, "Seed round money received", Math.round(inserted.find((i) => i.series === "Seed CCPS")?.investedInr ?? 0), 200]);
  await db.execute(sql`
    INSERT INTO "finance_transactions" ("id","company_id","tx_type","category","party_name","description","amount_inr","commission_rate_pct","commission_agent","commission_amount_inr","commission_status","tx_date","reference_no")
    VALUES ${sql.join(
      tx.map(
        ([type, cat, party, desc, amt, ago], i) =>
          sql`(${`tx_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${type}, ${cat}, ${party}, ${desc}, ${amt}, 0, NULL, 0, 'none', ${iso(addDays(new Date(), -ago))}, ${`REF-${between(10000, 99999)}-${i}`})`,
      ),
      sql`, `,
    )}
  `);

  const sub1 = roundTo(between(3, 12) * 100_000, 1000);
  const sub2 = roundTo(between(1, 6) * 100_000, 1000);
  const fy = (() => {
    const d = new Date();
    const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    return `${String(y).slice(2)}-${String(y + 1).slice(2)}`;
  })();
  const prefix = stemName.slice(0, 3).toUpperCase();
  await db.execute(sql`
    INSERT INTO "ops_invoices" ("id","company_id","invoice_number","client_name","client_tax_id","description","subtotal","tax_rate_pct","tax_amount","total_amount","commission_rate_pct","commission_agent","status","issue_date","due_date")
    VALUES
      (${`inv_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${`${prefix}/${fy}/007`}, ${customers[2]!}, '', ${`${p.sector.product} (SAC 998314)`}, ${sub1}, 18, ${Math.round(sub1 * 0.18)}, ${Math.round(sub1 * 1.18)}, 0, NULL, 'sent', ${iso(addDays(new Date(), -between(20, 40)))}, ${iso(addDays(new Date(), -between(2, 8)))}),
      (${`inv_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${`${prefix}/${fy}/006`}, ${customers[3]!}, '', ${`${p.sector.product} (SAC 998314)`}, ${sub2}, 18, ${Math.round(sub2 * 0.18)}, ${Math.round(sub2 * 1.18)}, 0, NULL, 'paid', ${iso(addDays(new Date(), -between(45, 70)))}, ${iso(addDays(new Date(), -between(30, 44)))})
  `);

  await db.execute(sql`
    INSERT INTO "ops_contractors" ("id","company_id","full_name","email","role_scope","tax_regime","tax_id","monthly_rate","ip_assigned","status")
    VALUES (${`con_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${`${pick(LAST)} & Associates, Company Secretaries`}, 'cs@example.com', 'Practising Company Secretary (ROC filings)', 'India Sec 194J (10% TDS)', '', ${between(15, 40) * 1000}, true, 'active')
  `);

  const past = iso(addDays(new Date(), -between(20, 50)));
  await db.execute(sql`
    INSERT INTO "ops_board_meetings" ("id","company_id","meeting_title","meeting_type","meeting_date","agenda_summary","quorum_status","status")
    VALUES
      (${`bm_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${p.stage === "new" ? "First board meeting" : "Quarterly board meeting"}, 'Board Meeting', ${meetingDate}, ${draftInputs.agenda.replace(/\n/g, "; ")}, '2/2 directors confirmed', 'scheduled'),
      (${`bm_${crypto.randomBytes(5).toString("hex")}`}, ${opsId}, ${p.stage === "new" ? "Subscribers' meeting" : "Board meeting: approve accounts for the AGM"}, 'Board Meeting', ${past}, 'Approve financial statements and the directors’ report; call the AGM', '2/2 directors present', 'held')
  `);

  const deadlines = buildDeadlines(p, opsId);
  await db.execute(sql`
    INSERT INTO "ops_compliance_deadlines" ("id","company_id","title","authority","frequency","due_date","penalty_risk","status")
    VALUES ${sql.join(
      deadlines.map((d) => sql`(${d.id}, ${d.companyId}, ${d.title}, ${d.authority}, ${d.frequency}, ${d.dueDate}, ${d.penalty}, ${d.status})`),
      sql`, `,
    )}
  `);

  await appendAuditEntry(
    {
      startupId,
      startupSlug: p.slug,
      actor: params.actor,
      action: "onboarding.sample_created",
      resourceType: "startup",
      resourceId: startupId,
      summary: `Created sample company ${p.name} for the guided tour`,
      metadata: { sample: true, stage: p.stage, createdAt: new Date(now - (now % day)).toISOString() },
      silentRealtime: true,
    },
    db,
  );

  return { slug: p.slug, name: p.name, opsCompanyId: opsId, stage: p.stage };
}

/** Sample companies already in this organisation. */
export async function listSampleCompanies(firmId: string): Promise<SeededSample[]> {
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.startups.slug, name: schema.startups.name, stage: schema.startups.stage })
    .from(schema.startups)
    .where(and(eq(schema.startups.firmId, firmId), like(schema.startups.slug, `${SAMPLE_SLUG_PREFIX}%`)));
  const stageOf = (label: string): SampleStage => (label === STAGE_LABEL.new ? "new" : label === STAGE_LABEL.series_a ? "series_a" : "seed");
  return rows.map((r) => ({ slug: r.slug, name: r.name, stage: stageOf(r.stage), opsCompanyId: opsIdForSample(r.slug) }));
}

/** Removes every sample company (both halves) from this organisation. Real companies are untouched. */
export async function deleteSampleCompanies(firmId: string): Promise<number> {
  const db = await getDb();
  const samples = await listSampleCompanies(firmId);
  if (samples.length === 0) return 0;
  await ensureOpsTenancy();
  const opsIds = samples.map((s) => s.opsCompanyId);
  const idList = sql.join(opsIds.map((id) => sql`${id}`), sql`, `);
  for (const table of ["hr_employees", "finance_transactions", "ops_invoices", "ops_contractors", "ops_board_meetings", "ops_compliance_deadlines", "ops_documents"]) {
    await db.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE "company_id" IN (${idList})`);
  }
  await db.execute(sql`DELETE FROM "company_letterheads" WHERE "id" IN (${idList}) AND "firm_id" = ${firmId}::uuid`);
  // The audit trail keeps the deleted company's id; an old foreign key would null it and break the hash chain.
  await dropAuditStartupForeignKey(db);
  await db
    .delete(schema.startups)
    .where(and(eq(schema.startups.firmId, firmId), like(schema.startups.slug, `${SAMPLE_SLUG_PREFIX}%`)));
  return samples.length;
}

/** How many samples each kind of organisation gets: one for a founder, three clients for a practice. */
export function sampleStagesFor(kind: string): SampleStage[] {
  return kind === "company" ? ["seed"] : ["series_a", "seed", "new"];
}
