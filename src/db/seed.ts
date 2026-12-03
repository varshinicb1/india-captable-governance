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
const NON_RESIDENT_HOLDERS = new Set(["Lion City Climate Fund Pte Ltd"]);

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
      cin: "U01100KA2021PTC000101 (SAMPLE)",
      sector: "Agritech",
      city: "Bengaluru",
      state: "Karnataka",
      stage: "Seed → Series A",
      incorporationYear: 2021,
      authorisedShares: 20_000_000,
      latestValuationInr: 280_000_000,
      founderName: "Rohan Deshmukh",
      summary: "Sample farm-input commerce startup preparing for Series A with an unconverted iSAFE and advisory phantom plan.",
      nextAction: "Model Series A dilution & draft PAS-3 / MGT-14 pack for CS review",
    },
    inst: [
      eq("Rohan Deshmukh", 4_000_000),
      eq("Meera Subramanian", 3_000_000),
      pool(600_000),
      grant("Core Engineering ESOPs", 400_000, 260_000, 10),
      ccps("Malnad Seed Syndicate", "Seed CCPS", 1_200_000, 25, { issueDate: "2023-05-12" }),
      {
        holder: "Vikramaditya Rao",
        holderType: "investor",
        kind: "isafe",
        series: "iSAFE 2024",
        investedInr: 5_000_000,
        capInr: 400_000_000,
        discountPct: 20,
        issueDate: "2024-06-10",
        notes: "iSAFE-style note converting on a qualified Series A.",
      },
      {
        holder: "Agronomy Advisory Phantom Plan",
        holderType: "advisor",
        kind: "phantom",
        series: "Phantom 2024",
        shares: 20_000,
        vestedShares: 15_000,
        strikeInr: 40,
        notes: "Cash-settled units; not equity shares.",
      },
    ],
    draftSeed: [
      {
        type: "board_notice",
        status: "in_review",
        reviewer: "CS Ananya Kulkarni",
        reviewNotes: "Confirm 7-day notice period under s.173(3) and attach registered valuer draft.",
        inputs: {
          companyName: "Kaveri Agritech Pvt Ltd",
          cin: "U01100KA2021PTC000101 (SAMPLE)",
          meetingDate: "2026-12-10",
          meetingTime: "11:00 IST",
          venue: "Registered Office, Indiranagar, Bengaluru / Video Conference",
          chair: "Rohan Deshmukh",
          agenda: "Consider Series A term sheet and valuation report\nApprove offer of Series A CCPS under private placement\nApprove conversion mechanics of iSAFE 2024\nRecommend authorised capital increase for EGM",
          instrument: "Series A CCPS (0.01% Compulsorily Convertible Preference Shares)",
          sharesOrAmount: "1,500,000 Series A CCPS (₹15 Cr)",
          allottee: "Deccan Growth Ventures Fund I",
          issuePrice: "₹100.00 (Face Value ₹10 + Premium ₹90)",
          signatory: "Rohan Deshmukh, Director",
        },
      },
      {
        type: "filing_checklist",
        status: "draft",
        inputs: {
          companyName: "Kaveri Agritech Pvt Ltd",
          cin: "U01100KA2021PTC000101 (SAMPLE)",
          meetingDate: "2026-12-10",
          meetingTime: "11:00 IST",
          venue: "Bengaluru",
          chair: "Rohan Deshmukh",
          agenda: "Series A allotment filings",
          instrument: "Series A CCPS",
          sharesOrAmount: "1,500,000 Series A CCPS",
          allottee: "Deccan Growth Ventures Fund I",
          issuePrice: "₹100.00",
          signatory: "Rohan Deshmukh, Director",
        },
      },
    ],
  },
  {
    s: {
      slug: "nilgiri-health-labs",
      name: "Nilgiri Health Labs Pvt Ltd",
      cin: "U85110TN2020PTC000204 (SAMPLE)",
      sector: "Healthtech",
      city: "Chennai",
      state: "Tamil Nadu",
      stage: "Series A",
      incorporationYear: 2020,
      authorisedShares: 30_000_000,
      latestValuationInr: 720_000_000,
      founderName: "Dr. Kavitha Sundaram",
      summary: "Sample diagnostics network with participating capped Series A CCPS and an interest-bearing CCD.",
      nextAction: "Review CCD accrued interest & conversion cap ahead of Series B",
    },
    inst: [
      eq("Dr. Kavitha Sundaram", 5_500_000),
      eq("Arjun Venkataraman", 2_500_000),
      pool(700_000),
      grant("Clinical & Tech ESOPs", 800_000, 520_000, 12),
      ccps("Coromandel Seed Fund I", "Seed CCPS", 800_000, 30, { seniority: 2, issueDate: "2022-09-01" }),
      ccps("Sahyadri Growth Fund II", "Series A CCPS", 1_500_000, 80, {
        participating: true,
        participationCapMultiple: 2,
        seniority: 1,
        issueDate: "2024-08-20",
      }),
      {
        holder: "Vindhya Venture Debt Co",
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
        reviewer: "CA Siddharth Mehta",
        reviewNotes: "Reviewed draft language; awaiting final valuer certificate date before Board circulation.",
        inputs: {
          companyName: "Nilgiri Health Labs Pvt Ltd",
          cin: "U85110TN2020PTC000204 (SAMPLE)",
          meetingDate: "2026-11-28",
          meetingTime: "15:00 IST",
          venue: "Registered Office, Guindy, Chennai",
          chair: "Dr. Kavitha Sundaram",
          agenda: "Approve ESOP grant tranche and note CCD interest accrual",
          instrument: "ESOP 2022 Options & CCD Conversion Note",
          sharesOrAmount: "120,000 Options",
          allottee: "Eligible Senior Clinical Staff",
          issuePrice: "₹12.00 exercise price",
          signatory: "Dr. Kavitha Sundaram, Director",
        },
      },
    ],
  },
  {
    s: {
      slug: "sutra-payments",
      name: "Sutra Payments Pvt Ltd",
      cin: "U72900MH2019PTC000318 (SAMPLE)",
      sector: "Fintech",
      city: "Mumbai",
      state: "Maharashtra",
      stage: "Series A",
      incorporationYear: 2019,
      authorisedShares: 25_000_000,
      latestValuationInr: 1_150_000_000,
      founderName: "Nikhil Joshi",
      summary: "Sample B2B payments infrastructure company with 1.5x senior CCPS preference and a revenue-share facility.",
      nextAction: "Stress-test exit waterfall with RBF obligation & prepare EGM special resolution",
    },
    inst: [
      eq("Nikhil Joshi", 6_000_000),
      eq("Devika Chatterjee", 2_000_000),
      eq("Early Employee Welfare Trust", 400_000, "employee"),
      pool(500_000),
      grant("Product & Risk ESOPs", 600_000, 450_000, 20),
      ccps("Konkan Seed Capital", "Seed CCPS", 1_000_000, 40, { seniority: 2, issueDate: "2022-06-15" }),
      ccps("Nariman Series A Partners", "Series A CCPS", 1_800_000, 120, { liqMultiple: 1.5, seniority: 1, issueDate: "2024-10-05" }),
      {
        holder: "Indus Revenue Finance Co",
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
          cin: "U72900MH2019PTC000318 (SAMPLE)",
          meetingDate: "2026-12-18",
          meetingTime: "10:30 IST",
          venue: "BKC, Mumbai / Video Conference",
          chair: "Nikhil Joshi",
          agenda: "Increase authorised share capital and expand ESOP 2022 pool",
          instrument: "Authorised Equity & ESOP Pool Expansion",
          sharesOrAmount: "5,000,000 Equity Shares (₹5 Cr Authorised Capital increase)",
          allottee: "ESOP 2022 Pool / General Corporate Reserve",
          issuePrice: "Face Value ₹10.00",
          signatory: "Nikhil Joshi, Managing Director",
          resolutionKind: "Special",
        },
      },
    ],
  },
  {
    s: {
      slug: "orbital-loom-robotics",
      name: "Orbital Loom Robotics Pvt Ltd",
      cin: "U29299MH2022PTC000409 (SAMPLE)",
      sector: "Deeptech / Robotics",
      city: "Pune",
      state: "Maharashtra",
      stage: "Seed",
      incorporationYear: 2022,
      authorisedShares: 15_000_000,
      latestValuationInr: 220_000_000,
      founderName: "Tanvi Gokhale",
      summary: "Sample textile-automation robotics company bridging seed with both a CCD and an iSAFE note.",
      nextAction: "Model dual-note conversion & prepare SH-7 capital alteration draft",
    },
    inst: [
      eq("Tanvi Gokhale", 3_500_000),
      eq("Pranav Kulkarni", 3_500_000),
      eq("Harish Menon", 1_000_000),
      pool(900_000),
      grant("Robotics Engineering ESOPs", 300_000, 120_000, 10),
      ccps("Pune Deeptech Seed Fund", "Seed CCPS", 800_000, 50, { issueDate: "2023-11-01" }),
      {
        holder: "Deccan Bridge Angels",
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
        holder: "Arundhati Patwardhan",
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
          cin: "U29299MH2022PTC000409 (SAMPLE)",
          meetingDate: "2026-12-05",
          meetingTime: "16:00 IST",
          venue: "Baner, Pune",
          chair: "Tanvi Gokhale",
          agenda: "Review CCD 2024-A and iSAFE 2025 conversion schedule\nApprove SH-4 transfer verification process for angel secondary",
          instrument: "CCD 2024-A & iSAFE 2025",
          sharesOrAmount: "₹2 Cr aggregate bridge notes",
          allottee: "Bridge Note Holders",
          issuePrice: "As per qualified round formula",
          signatory: "Tanvi Gokhale, Director",
        },
      },
    ],
  },
  {
    s: {
      slug: "dhanu-climate",
      name: "Dhanu Climate Solutions Pvt Ltd",
      cin: "U40106TG2018PTC000512 (SAMPLE)",
      sector: "Climate / Energy",
      city: "Hyderabad",
      state: "Telangana",
      stage: "Series B",
      incorporationYear: 2018,
      authorisedShares: 40_000_000,
      latestValuationInr: 2_400_000_000,
      founderName: "Srinivas Reddy",
      summary: "Sample solar-storage enterprise with stacked Series A/B liquidation preferences and employee phantom plan.",
      nextAction: "Audit stacked preference waterfall & refresh Investor/Auditor data room links",
    },
    inst: [
      eq("Srinivas Reddy", 7_000_000),
      eq("Anjali Krishnan", 4_000_000),
      eq("Employee Equity Trust", 600_000, "employee"),
      pool(1_100_000),
      grant("Leadership & Grid Ops ESOPs", 1_300_000, 980_000, 15),
      ccps("Godavari Impact Fund", "Series A CCPS", 2_000_000, 60, { participating: true, seniority: 2, issueDate: "2023-03-10" }),
      ccps("Bharat Infra Growth Partners", "Series B CCPS", 2_500_000, 140, { liqMultiple: 1, seniority: 1, issueDate: "2026-11-14" }),
      ccps("Lion City Climate Fund Pte Ltd", "Series B CCPS", 500_000, 140, { liqMultiple: 1, seniority: 1, issueDate: "2026-11-14" }),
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
        reviewer: "CS Ananya Kulkarni",
        reviewNotes: "Verify FC-GPR timelines for Series B non-resident LP tranche.",
        inputs: {
          companyName: "Dhanu Climate Solutions Pvt Ltd",
          cin: "U40106TG2018PTC000512 (SAMPLE)",
          meetingDate: "2026-12-15",
          meetingTime: "14:00 IST",
          venue: "HITEC City, Hyderabad",
          chair: "Srinivas Reddy",
          agenda: "Series B post-allotment compliance checklist",
          instrument: "Series B CCPS",
          sharesOrAmount: "2,500,000 Series B CCPS",
          allottee: "Bharat Infra Growth Partners",
          issuePrice: "₹140.00",
          signatory: "Srinivas Reddy, Managing Director",
        },
      },
    ],
  },
];

const DOCS: [string, string, string, string][] = [
  ["Memorandum & Articles of Association", "Constitutional", "Sample · 1.2 MB", "Sample entry. Upload the signed copy under Files."],
  ["Shareholders' Agreement — Draft Pack", "Investor", "Sample · 2.4 MB", "Draft awaiting sign-off by corporate counsel."],
  ["Fully Diluted Cap Table & ESOP Register", "Equity", "Sample · 480 KB", "Register snapshot generated from the cap table."],
  ["Board & EGM Minutes Register (SS-1 / SS-2)", "Secretarial", "Sample · 860 KB", "Sample register entry; not an official statutory record."],
  ["ESOP 2022 Scheme & Grant Letter Template", "Equity", "Sample · 610 KB", "Template; needs CA, CS or legal review before adoption."],
  ["Valuation Certificate & PAS-3 Reference Pack", "Compliance", "Sample · 1.8 MB", "Sample entry; attach the valuation certificate and PAS-3 under Files."],
];

export async function seedIfEmpty(db: Db) {
  const [{ n }] = (await db.select({ n: count() }).from(firms)) as [{ n: number }];
  if (n > 0) return false;

  const [firm] = await db
    .insert(firms)
    .values({
      name: "Mehta & Kulkarni CA/CS Associates (Sample)",
      city: "Bengaluru · Mumbai",
      registrationNote: "Sample CA/CS practice. Not a real firm.",
    })
    .returning();

  // Seed default synthetic demo operator account for optional hardened auth + MFA testing
  // Demo-only operator: password sign-in works only while demo sign-in is enabled (see isDemoSignInEnabled).
  const [demoUser] = await db
    .insert(workspaceUsers)
    .values({
      email: "cs.lead@sutraledger.demo",
      name: "CS Ananya Kulkarni (Sample)",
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
      summary: `Created sample CA/CS firm "${firm!.name}" with AES-256-GCM envelope encryption`,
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
            address: i.holderType === "founder" ? `${seed.s.city}, ${seed.s.state}` : nonResident ? "Singapore" : null,
            nationality: nonResident ? "Singapore" : "India",
            residentStatus: nonResident ? "non_resident" : "resident",
            fatherOrSpouseName: i.holderType === "founder" ? "On file" : null,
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
        token: process.env.NODE_ENV === "production" ? crypto.randomBytes(24).toString("base64url") : `demo-${seed.s.slug}-investor`,
        recipientLabel: "Lead Series A/B Diligence Team",
        role: "investor",
        watermark: `CONFIDENTIAL · INVESTOR VIEW · ${seed.s.name}`,
        expiresAt: new Date(now + 7 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[2]!.id,
        token: process.env.NODE_ENV === "production" ? crypto.randomBytes(24).toString("base64url") : `demo-${seed.s.slug}-auditor`,
        recipientLabel: "Statutory Audit Team",
        role: "auditor",
        watermark: `AUDIT READ-ONLY · ${seed.s.name}`,
        expiresAt: new Date(now + 14 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[3]!.id,
        token: process.env.NODE_ENV === "production" ? crypto.randomBytes(24).toString("base64url") : `demo-${seed.s.slug}-cacs`,
        recipientLabel: "External Practicing CS Reviewer",
        role: "ca_cs",
        watermark: `CA/CS REVIEW COPY · ${seed.s.name}`,
        expiresAt: new Date(now - 2 * day),
      },
      {
        startupId: st!.id,
        documentId: docs[1]!.id,
        token: process.env.NODE_ENV === "production" ? crypto.randomBytes(24).toString("base64url") : `demo-${seed.s.slug}-revoked`,
        recipientLabel: "Former Prospective Investor",
        role: "investor",
        watermark: `REVOKED · ${seed.s.name}`,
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
        summary: `Added sample cap table (${instWithIds.length} instruments), secretarial drafts, and data-room links for ${st!.name}`,
        metadata: { slug: st!.slug, cin: st!.cin, instruments: instWithIds.length },
        silentRealtime: true,
      },
      db,
    );
  }
  return true;
}
