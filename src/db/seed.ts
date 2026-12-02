import crypto from "node:crypto";
import { count } from "drizzle-orm";
import type { Db } from "./index";
import { documents, drafts, firms, instruments, orgMemberships, shareLinks, startups, workspaceUsers } from "./schema";
import { renderDraft, type DraftInputs, type DraftType } from "@/lib/drafts";
import { encryptOptionalField } from "@/lib/security/crypto";
import { hashPassword } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { creationEvent, recordEvents, upsertStakeholders } from "@/lib/registers/ledger";

/** Synthetic, format-valid PANs so the demo registers look complete; deterministic per name. */
function syntheticPan(name: string, entity: boolean) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const letter = (k: number) => L[(h >>> k) % L.length]!;
  const surname = name.replace(/\(.*\)/, "").trim().split(/\s+/).pop()?.[0]?.toUpperCase() ?? "X";
  return `${letter(1)}${letter(5)}${letter(9)}${entity ? "F" : "P"}${/[A-Z]/.test(surname) ? surname : "X"}${String(1000 + (h % 9000))}${letter(13)}`;
}

/** Investors outside India in the demo data, so the FEMA packs have something to show. */
const NON_RESIDENT_HOLDERS = new Set(["Lion City Climate Fund Pte Ltd (synthetic)"]);

type Inst = Partial<typeof instruments.$inferInsert> &
  Pick<typeof instruments.$inferInsert, "holder" | "holderType" | "kind" | "series">;

const eq = (holder: string, shares: number, holderType = "founder"): Inst => ({
  holder,
  holderType,
  kind: "equity",
  series: "Equity",
  shares,
  vestedShares: shares,
  issueDate: "2021-04-01",
});
const pool = (shares: number): Inst => ({
  holder: "ESOP Pool (Unallocated)",
  holderType: "pool",
  kind: "esop_pool",
  series: "ESOP 2022",
  shares,
  vestedShares: 0,
});
const grant = (holder: string, shares: number, vestedShares: number, strikeInr: number): Inst => ({
  holder,
  holderType: "employee",
  kind: "esop_grant",
  series: "ESOP 2022",
  shares,
  vestedShares,
  strikeInr,
  issueDate: "2023-01-15",
});
const ccps = (holder: string, series: string, shares: number, pricePerShare: number, o: Partial<Inst> = {}): Inst => ({
  holder,
  holderType: "investor",
  kind: "ccps",
  series,
  shares,
  vestedShares: shares,
  investedInr: shares * pricePerShare,
  conversionRatio: 1,
  liqMultiple: 1,
  seniority: 1,
  ...o,
});

interface Seed {
  s: Omit<typeof startups.$inferInsert, "firmId">;
  inst: Inst[];
  draftSeed: { type: DraftType; status: "draft" | "in_review" | "reviewed_by_human"; reviewer?: string; reviewNotes?: string; inputs: DraftInputs }[];
}

const SEEDS: Seed[] = [
  {
    s: {
      slug: "kaveri-agritech",
      name: "Kaveri Agritech Pvt Ltd",
      cin: "U01100KA2021PTC000101 (SYNTHETIC)",
      sector: "Agritech",
      city: "Bengaluru",
      state: "Karnataka",
      stage: "Seed → Series A",
      incorporationYear: 2021,
      authorisedShares: 20_000_000,
      latestValuationInr: 280_000_000,
      founderName: "Rohan Deshmukh (synthetic)",
      summary: "Synthetic farm-input commerce startup preparing for Series A with an unconverted iSAFE and advisory phantom plan.",
      nextAction: "Model Series A dilution & draft PAS-3 / MGT-14 pack for CS review",
    },
    inst: [
      eq("Rohan Deshmukh (synthetic)", 4_000_000),
      eq("Meera Subramanian (synthetic)", 3_000_000),
      pool(600_000),
      grant("Core Engineering ESOPs (synthetic)", 400_000, 260_000, 10),
      ccps("Malnad Seed Syndicate (synthetic)", "Seed CCPS", 1_200_000, 25, { issueDate: "2023-05-12" }),
      {
        holder: "Vikramaditya Rao (synthetic)",
        holderType: "investor",
        kind: "isafe",
        series: "iSAFE 2024",
        investedInr: 5_000_000,
        capInr: 400_000_000,
        discountPct: 20,
        issueDate: "2024-06-10",
        notes: "Synthetic iSAFE-style note converting on qualified Series A.",
      },
      {
        holder: "Agronomy Advisory Phantom Plan",
        holderType: "advisor",
        kind: "phantom",
        series: "Phantom 2024",
        shares: 20_000,
        vestedShares: 15_000,
        strikeInr: 40,
        notes: "Cash-settled synthetic units; not equity shares.",
      },
    ],
    draftSeed: [
      {
        type: "board_notice",
        status: "in_review",
        reviewer: "CS Ananya Kulkarni (synthetic)",
        reviewNotes: "Confirm 7-day notice period under s.173(3) and attach registered valuer draft.",
        inputs: {
          companyName: "Kaveri Agritech Pvt Ltd",
          cin: "U01100KA2021PTC000101 (SYNTHETIC)",
          meetingDate: "2026-12-10",
          meetingTime: "11:00 IST",
          venue: "Registered Office, Indiranagar, Bengaluru / Video Conference",
          chair: "Rohan Deshmukh (synthetic)",
          agenda: "Consider Series A term sheet and valuation report\nApprove offer of Series A CCPS under private placement\nApprove conversion mechanics of iSAFE 2024\nRecommend authorised capital increase for EGM",
          instrument: "Series A CCPS (0.01% Compulsorily Convertible Preference Shares)",
          sharesOrAmount: "1,500,000 Series A CCPS (₹15 Cr)",
          allottee: "Deccan Growth Ventures Fund I (synthetic)",
          issuePrice: "₹100.00 (Face Value ₹10 + Premium ₹90)",
          signatory: "Rohan Deshmukh, Director (synthetic)",
        },
      },
      {
        type: "filing_checklist",
        status: "draft",
        inputs: {
          companyName: "Kaveri Agritech Pvt Ltd",
          cin: "U01100KA2021PTC000101 (SYNTHETIC)",
          meetingDate: "2026-12-10",
          meetingTime: "11:00 IST",
          venue: "Bengaluru",
          chair: "Rohan Deshmukh (synthetic)",
          agenda: "Series A allotment filings",
          instrument: "Series A CCPS",
          sharesOrAmount: "1,500,000 Series A CCPS",
          allottee: "Deccan Growth Ventures Fund I (synthetic)",
          issuePrice: "₹100.00",
          signatory: "Rohan Deshmukh, Director (synthetic)",
        },
      },
    ],
  },
  {
    s: {
      slug: "nilgiri-health-labs",
      name: "Nilgiri Health Labs Pvt Ltd",
      cin: "U85110TN2020PTC000204 (SYNTHETIC)",
      sector: "Healthtech",
      city: "Chennai",
      state: "Tamil Nadu",
      stage: "Series A",
      incorporationYear: 2020,
      authorisedShares: 30_000_000,
      latestValuationInr: 720_000_000,
      founderName: "Dr. Kavitha Sundaram (synthetic)",
      summary: "Synthetic diagnostics network with participating capped Series A CCPS and an interest-bearing CCD.",
      nextAction: "Review CCD accrued interest & conversion cap ahead of Series B",
    },
    inst: [
      eq("Dr. Kavitha Sundaram (synthetic)", 5_500_000),
      eq("Arjun Venkataraman (synthetic)", 2_500_000),
      pool(700_000),
      grant("Clinical & Tech ESOPs (synthetic)", 800_000, 520_000, 12),
      ccps("Coromandel Seed Fund I (synthetic)", "Seed CCPS", 800_000, 30, { seniority: 2, issueDate: "2022-09-01" }),
      ccps("Sahyadri Growth Fund II (synthetic)", "Series A CCPS", 1_500_000, 80, {
        participating: true,
        participationCapMultiple: 2,
        seniority: 1,
        issueDate: "2024-08-20",
      }),
      {
        holder: "Vindhya Venture Debt Co (synthetic)",
        holderType: "investor",
        kind: "ccd",
        series: "CCD 2024",
        investedInr: 20_000_000,
        interestPct: 12,
        accruedYears: 1,
        discountPct: 15,
        capInr: 600_000_000,
        issueDate: "2024-03-01",
        notes: "12% p.a. simple interest; compulsorily convertible before 10 years.",
      },
    ],
    draftSeed: [
      {
        type: "board_resolution",
        status: "reviewed_by_human",
        reviewer: "CA Siddharth Mehta (synthetic)",
        reviewNotes: "Reviewed draft language; awaiting final valuer certificate date before Board circulation.",
        inputs: {
          companyName: "Nilgiri Health Labs Pvt Ltd",
          cin: "U85110TN2020PTC000204 (SYNTHETIC)",
          meetingDate: "2026-11-28",
          meetingTime: "15:00 IST",
          venue: "Registered Office, Guindy, Chennai",
          chair: "Dr. Kavitha Sundaram (synthetic)",
          agenda: "Approve ESOP grant tranche and note CCD interest accrual",
          instrument: "ESOP 2022 Options & CCD Conversion Note",
          sharesOrAmount: "120,000 Options",
          allottee: "Eligible Senior Clinical Staff (synthetic)",
          issuePrice: "₹12.00 exercise price",
          signatory: "Dr. Kavitha Sundaram, Director (synthetic)",
        },
      },
    ],
  },
  {
    s: {
      slug: "sutra-payments",
      name: "Sutra Payments Pvt Ltd",
      cin: "U72900MH2019PTC000318 (SYNTHETIC)",
      sector: "Fintech",
      city: "Mumbai",
      state: "Maharashtra",
      stage: "Series A",
      incorporationYear: 2019,
      authorisedShares: 25_000_000,
      latestValuationInr: 1_150_000_000,
      founderName: "Nikhil Joshi (synthetic)",
      summary: "Synthetic B2B payments infrastructure company with 1.5x senior CCPS preference and a revenue-share facility.",
      nextAction: "Stress-test exit waterfall with RBF obligation & prepare EGM special resolution",
    },
    inst: [
      eq("Nikhil Joshi (synthetic)", 6_000_000),
      eq("Devika Chatterjee (synthetic)", 2_000_000),
      eq("Early Employee Welfare Trust (synthetic)", 400_000, "employee"),
      pool(500_000),
      grant("Product & Risk ESOPs (synthetic)", 600_000, 450_000, 20),
      ccps("Konkan Seed Capital (synthetic)", "Seed CCPS", 1_000_000, 40, { seniority: 2, issueDate: "2022-06-15" }),
      ccps("Nariman Series A Partners (synthetic)", "Series A CCPS", 1_800_000, 120, { liqMultiple: 1.5, seniority: 1, issueDate: "2024-10-05" }),
      {
        holder: "Indus Revenue Finance Co (synthetic)",
        holderType: "investor",
        kind: "rev_share",
        series: "RBF 2024",
        investedInr: 15_000_000,
        liqMultiple: 1.5,
        paidToDateInr: 4_000_000,
        notes: "Repaid from monthly revenue until 1.5x cap; contractual obligation senior to equity.",
      },
    ],
    draftSeed: [
      {
        type: "shareholder_resolution",
        status: "draft",
        inputs: {
          companyName: "Sutra Payments Pvt Ltd",
          cin: "U72900MH2019PTC000318 (SYNTHETIC)",
          meetingDate: "2026-12-18",
          meetingTime: "10:30 IST",
          venue: "BKC, Mumbai / Video Conference",
          chair: "Nikhil Joshi (synthetic)",
          agenda: "Increase authorised share capital and expand ESOP 2022 pool",
          instrument: "Authorised Equity & ESOP Pool Expansion",
          sharesOrAmount: "5,000,000 Equity Shares (₹5 Cr Authorised Capital increase)",
          allottee: "ESOP 2022 Pool / General Corporate Reserve",
          issuePrice: "Face Value ₹10.00",
          signatory: "Nikhil Joshi, Managing Director (synthetic)",
          resolutionKind: "Special",
        },
      },
    ],
  },
  {
    s: {
      slug: "orbital-loom-robotics",
      name: "Orbital Loom Robotics Pvt Ltd",
      cin: "U29299MH2022PTC000409 (SYNTHETIC)",
      sector: "Deeptech / Robotics",
      city: "Pune",
      state: "Maharashtra",
      stage: "Seed",
      incorporationYear: 2022,
      authorisedShares: 15_000_000,
      latestValuationInr: 220_000_000,
      founderName: "Tanvi Gokhale (synthetic)",
      summary: "Synthetic textile-automation robotics company bridging seed with both a CCD and an iSAFE note.",
      nextAction: "Model dual-note conversion & prepare SH-7 capital alteration draft",
    },
    inst: [
      eq("Tanvi Gokhale (synthetic)", 3_500_000),
      eq("Pranav Kulkarni (synthetic)", 3_500_000),
      eq("Harish Menon (synthetic)", 1_000_000),
      pool(900_000),
      grant("Robotics Engineering ESOPs (synthetic)", 300_000, 120_000, 10),
      ccps("Pune Deeptech Seed Fund (synthetic)", "Seed CCPS", 800_000, 50, { issueDate: "2023-11-01" }),
      {
        holder: "Deccan Bridge Angels (synthetic)",
        holderType: "investor",
        kind: "ccd",
        series: "CCD 2024-A",
        investedInr: 12_000_000,
        interestPct: 9,
        accruedYears: 0.75,
        discountPct: 20,
        issueDate: "2024-02-01",
      },
      {
        holder: "Arundhati Patwardhan (synthetic)",
        holderType: "investor",
        kind: "isafe",
        series: "iSAFE 2025",
        investedInr: 8_000_000,
        capInr: 300_000_000,
        discountPct: 0,
        issueDate: "2025-01-20",
      },
    ],
    draftSeed: [
      {
        type: "minutes",
        status: "draft",
        inputs: {
          companyName: "Orbital Loom Robotics Pvt Ltd",
          cin: "U29299MH2022PTC000409 (SYNTHETIC)",
          meetingDate: "2026-12-05",
          meetingTime: "16:00 IST",
          venue: "Baner, Pune",
          chair: "Tanvi Gokhale (synthetic)",
          agenda: "Review CCD 2024-A and iSAFE 2025 conversion schedule\nApprove SH-4 transfer verification process for angel secondary",
          instrument: "CCD 2024-A & iSAFE 2025",
          sharesOrAmount: "₹2 Cr aggregate bridge notes",
          allottee: "Bridge Note Holders (synthetic)",
          issuePrice: "As per qualified round formula",
          signatory: "Tanvi Gokhale, Director (synthetic)",
        },
      },
    ],
  },
  {
    s: {
      slug: "dhanu-climate",
      name: "Dhanu Climate Solutions Pvt Ltd",
      cin: "U40106TG2018PTC000512 (SYNTHETIC)",
      sector: "Climate / Energy",
      city: "Hyderabad",
      state: "Telangana",
      stage: "Series B",
      incorporationYear: 2018,
      authorisedShares: 40_000_000,
      latestValuationInr: 2_400_000_000,
      founderName: "Srinivas Reddy (synthetic)",
      summary: "Synthetic solar-storage enterprise with stacked Series A/B liquidation preferences and employee phantom plan.",
      nextAction: "Audit stacked preference waterfall & refresh Investor/Auditor data room links",
    },
    inst: [
      eq("Srinivas Reddy (synthetic)", 7_000_000),
      eq("Anjali Krishnan (synthetic)", 4_000_000),
      eq("Employee Equity Trust (synthetic)", 600_000, "employee"),
      pool(1_100_000),
      grant("Leadership & Grid Ops ESOPs (synthetic)", 1_300_000, 980_000, 15),
      ccps("Godavari Impact Fund (synthetic)", "Series A CCPS", 2_000_000, 60, { participating: true, seniority: 2, issueDate: "2023-03-10" }),
      ccps("Bharat Infra Growth Partners (synthetic)", "Series B CCPS", 2_500_000, 140, { liqMultiple: 1, seniority: 1, issueDate: "2026-11-14" }),
      ccps("Lion City Climate Fund Pte Ltd (synthetic)", "Series B CCPS", 500_000, 140, { liqMultiple: 1, seniority: 1, issueDate: "2026-11-14" }),
      {
        holder: "Field Engineering Phantom Plan",
        holderType: "employee",
        kind: "phantom",
        series: "Phantom 2023",
        shares: 150_000,
        vestedShares: 110_000,
        strikeInr: 60,
        notes: "Cash-settled appreciation rights on exit; non-dilutive to share count.",
      },
    ],
    draftSeed: [
      {
        type: "filing_checklist",
        status: "in_review",
        reviewer: "CS Ananya Kulkarni (synthetic)",
        reviewNotes: "Verify FC-GPR timelines for Series B non-resident LP tranche.",
        inputs: {
          companyName: "Dhanu Climate Solutions Pvt Ltd",
          cin: "U40106TG2018PTC000512 (SYNTHETIC)",
          meetingDate: "2026-12-15",
          meetingTime: "14:00 IST",
          venue: "HITEC City, Hyderabad",
          chair: "Srinivas Reddy (synthetic)",
          agenda: "Series B post-allotment compliance checklist",
          instrument: "Series B CCPS",
          sharesOrAmount: "2,500,000 Series B CCPS",
          allottee: "Bharat Infra Growth Partners (synthetic)",
          issuePrice: "₹140.00",
          signatory: "Srinivas Reddy, Managing Director (synthetic)",
        },
      },
    ],
  },
];

const DOCS: [string, string, string, string][] = [
  ["Memorandum & Articles of Association (Synthetic Placeholder)", "Constitutional", "Simulated · 1.2 MB", "Synthetic metadata entry only. No actual binary file is uploaded or stored."],
  ["Shareholders' Agreement — Draft Pack", "Investor", "Simulated · 2.4 MB", "Synthetic draft placeholder awaiting qualified corporate counsel sign-off."],
  ["Fully Diluted Cap Table & ESOP Register", "Equity", "Simulated · 480 KB", "Live synthetic register snapshot generated inside this demo workspace."],
  ["Board & EGM Minutes Register (SS-1 / SS-2)", "Secretarial", "Simulated · 860 KB", "Synthetic secretarial register placeholder — not an official statutory record."],
  ["ESOP 2022 Scheme & Grant Letter Template", "Equity", "Simulated · 610 KB", "Synthetic template metadata; requires CA/CS/legal review before adoption."],
  ["Valuation Certificate & PAS-3 Reference Pack", "Compliance", "Simulated · 1.8 MB", "Synthetic diligence placeholder; no real MCA filing or valuation certificate is attached."],
];

export async function seedIfEmpty(db: Db) {
  const [{ n }] = (await db.select({ n: count() }).from(firms)) as [{ n: number }];
  if (n > 0) return false;

  const [firm] = await db
    .insert(firms)
    .values({
      name: "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)",
      city: "Bengaluru · Mumbai",
      registrationNote: "Fictional multi-client CA/CS practice for demonstration only — not a real firm.",
    })
    .returning();

  // Seed default synthetic demo operator account for optional hardened auth + MFA testing
  // Demo-only operator: password sign-in works only while demo sign-in is enabled (see isDemoSignInEnabled).
  const [demoUser] = await db
    .insert(workspaceUsers)
    .values({
      email: "cs.lead@sutraledger.demo",
      name: "CS Ananya Kulkarni (Synthetic Demo)",
      role: "ca_cs",
      authProvider: "demo-seed",
      passwordHash: hashPassword("DemoSecure#2026"),
      emailVerifiedAt: new Date(),
      activeFirmId: firm!.id,
      mfaEnabled: false,
      sessionVersion: 1,
    })
    .returning();
  await db.insert(orgMemberships).values({ firmId: firm!.id, userId: demoUser!.id, role: "owner" });

  await appendAuditEntry(
    {
      actor: "system:seed",
      action: "workspace.initialized",
      resourceType: "firm",
      resourceId: firm!.id,
      summary: `Initialized synthetic CA/CS firm "${firm!.name}" with AES-256-GCM envelope encryption`,
      metadata: { syntheticDemo: true, clientCount: SEEDS.length },
      silentRealtime: true,
    },
    db,
  );

  const day = 86_400_000;
  for (const seed of SEEDS) {
    const [st] = await db.insert(startups).values({ ...seed.s, firmId: firm!.id }).returning();

    // Insert instruments with envelope-encrypted confidential notes bound to startupId|instrumentId
    const instWithIds = seed.inst.map((i) => {
      const id = crypto.randomUUID();
      return {
        ...i,
        id,
        startupId: st!.id,
        notes: encryptOptionalField(i.notes ?? null, st!.id, id),
      };
    });
    const insertedInstruments = await db.insert(instruments).values(instWithIds).returning();
    // Seed the securities ledger and stakeholder profiles so registers and filing packs have history to show.
    await recordEvents(
      db,
      insertedInstruments.map((i) => creationEvent(i, "seed", { fallbackDate: `${seed.s.incorporationYear}-04-01` })),
    );
    await upsertStakeholders(
      db,
      st!.id,
      insertedInstruments
        .filter((i) => i.kind !== "esop_pool")
        .map((i) => {
          const entity = /fund|capital|partners|ventures|trust|syndicate|angels|co\b|plan|esops|ltd|llp/i.test(i.holder);
          const nonResident = NON_RESIDENT_HOLDERS.has(i.holder);
          return {
            name: i.holder,
            holderType: i.holderType,
            category: entity ? "body_corporate" : "individual",
            pan: nonResident ? null : syntheticPan(i.holder, entity),
            // Founders have full KYC on file; investors are left partly complete to show the gaps view.
            address: i.holderType === "founder" ? `${seed.s.city}, ${seed.s.state} (synthetic)` : nonResident ? "Singapore (synthetic)" : null,
            nationality: nonResident ? "Singapore" : "India",
            residentStatus: nonResident ? "non_resident" : "resident",
            fatherOrSpouseName: i.holderType === "founder" ? "On file (synthetic)" : null,
          };
        }),
    );

    const docs = await db
      .insert(documents)
      .values(DOCS.map(([name, category, sizeLabel, description]) => ({ startupId: st!.id, name, category, sizeLabel, description })))
      .returning();

    const now = Date.now();
    await db.insert(shareLinks).values([
      {
        startupId: st!.id,
        documentId: null,
        token: `demo-${seed.s.slug}-investor`,
        recipientLabel: "Lead Series A/B Diligence Team (synthetic)",
        role: "investor",
        watermark: `CONFIDENTIAL · INVESTOR VIEW · ${seed.s.name} · SYNTHETIC DEMO`,
        expiresAt: new Date(now + 7 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[2]!.id,
        token: `demo-${seed.s.slug}-auditor`,
        recipientLabel: "Statutory Audit Team (synthetic)",
        role: "auditor",
        watermark: `AUDIT READ-ONLY · ${seed.s.name} · SYNTHETIC DEMO`,
        expiresAt: new Date(now + 14 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[3]!.id,
        token: `demo-${seed.s.slug}-cacs`,
        recipientLabel: "External Practicing CS Reviewer (synthetic)",
        role: "ca_cs",
        watermark: `CA/CS REVIEW COPY · ${seed.s.name} · SYNTHETIC DEMO`,
        expiresAt: new Date(now - 2 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[1]!.id,
        token: `demo-${seed.s.slug}-revoked`,
        recipientLabel: "Former Prospective Investor (synthetic)",
        role: "investor",
        watermark: `REVOKED · ${seed.s.name} · SYNTHETIC DEMO`,
        expiresAt: new Date(now + 10 * day),
        revokedAt: new Date(now - day),
      },
    ]);

    for (const ds of seed.draftSeed) {
      const rendered = renderDraft(ds.type, ds.inputs);
      const draftId = crypto.randomUUID();
      await db.insert(drafts).values({
        id: draftId,
        startupId: st!.id,
        type: ds.type,
        title: rendered.title,
        inputs: ds.inputs as unknown as Record<string, string>,
        body: rendered.body,
        generator: "local-template",
        status: ds.status,
        reviewer: ds.reviewer ?? null,
        reviewNotes: encryptOptionalField(ds.reviewNotes ?? null, st!.id, draftId),
        reviewedAt: ds.status === "reviewed_by_human" ? new Date(now - 12 * 3_600_000) : null,
      });
    }

    await appendAuditEntry(
      {
        startupId: st!.id,
        startupSlug: st!.slug,
        actor: "system:seed",
        action: "startup.seeded",
        resourceType: "startup",
        resourceId: st!.id,
        summary: `Seeded synthetic cap table (${instWithIds.length} instruments), secretarial drafts, and data-room links for ${st!.name}`,
        metadata: { slug: st!.slug, cin: st!.cin, instruments: instWithIds.length },
        silentRealtime: true,
      },
      db,
    );
  }
  return true;
}
