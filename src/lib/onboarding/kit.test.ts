import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTemplateFile } from "@/lib/templates/engine";
import { buildTemplateContext } from "@/lib/templates/context";
import { defaultDesign } from "@/lib/letterhead/design";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OrgMember } from "@/lib/org/types";
import { BLANK, FOUNDER_KIT, PRACTICE_KIT, kitFor, leftoverTokens, renderKitDocument, type KitInput } from "./kit";
import { decodeIdentity, gstinMatchesPan, mergeIdentities, nameSuffixHint } from "./identity";

const tplDir = path.join(process.cwd(), "public/doc-templates/t");
const load = (id: string) => parseTemplateFile(fs.readFileSync(path.join(tplDir, `${id}.md`), "utf8"));

const lh: CompanyLetterhead = {
  id: "c1",
  domain: "",
  jurisdiction: "IN",
  currency: "INR",
  companyName: "Tarangini Robotics Private Limited",
  tagline: "",
  cin: "U62013KA2025PTC198421",
  gstin: "29AAKCT1234F1Z5",
  registeredAddress: "12, 4th Cross, Indiranagar, Bengaluru, Karnataka 560038",
  email: "hello@tarangini.in",
  phone: "+91 80 4000 1234",
  website: "tarangini.in",
  logoDataUrl: null,
  accentColor: "#1b2733",
  templateStyle: "executive",
  watermarkEnabled: false,
  watermarkText: "",
  watermarkOpacity: 0.06,
  signatoryName: "Meera Rao",
  signatoryTitle: "Director",
  footerNote: "",
  design: { ...defaultDesign(), pan: "AAKCT1234F" },
  updatedAt: "",
};

const member = (over: Partial<OrgMember>): OrgMember => ({
  id: over.fullName ?? "m",
  companyId: "c1",
  fullName: "",
  designation: "Director",
  role: "director",
  department: "",
  email: "",
  phone: "",
  din: "",
  pan: "",
  address: "",
  reportsTo: null,
  isSignatory: false,
  signingScopes: [],
  signingLimit: 0,
  signOrder: 100,
  appointedOn: "",
  updatedAt: "",
  ...over,
});

const org = [
  member({ fullName: "Meera Rao", designation: "CEO and Director", din: "01234567", isSignatory: true, signingScopes: ["all"], signOrder: 1 }),
  member({ fullName: "Arjun Shah", designation: "CTO and Director", din: "07654321" }),
];
const input: KitInput = {
  kind: "founder",
  founders: [
    { name: "Meera Rao", designation: "CEO", equityPct: 60, isDirector: true },
    { name: "Arjun Shah", designation: "CTO", equityPct: 40, isDirector: true },
  ],
};

describe("company kit", () => {
  const ctx = buildTemplateContext(lh, org, new Date("2026-12-03T10:00:00Z"));

  it("uses templates that exist in the library", () => {
    for (const spec of [...FOUNDER_KIT, ...PRACTICE_KIT]) expect(fs.existsSync(path.join(tplDir, `${spec.templateId}.md`)), spec.templateId).toBe(true);
  });

  it("fills every document with the saved company details and leaves no raw placeholders", () => {
    const docs = kitFor(input).map((spec) => renderKitDocument(spec, load(spec.templateId), ctx, input));
    expect(docs.length).toBeGreaterThanOrEqual(10);
    for (const d of docs) {
      expect(leftoverTokens(d.text), d.templateId).toEqual([]);
      expect(d.text.toLowerCase(), d.templateId).toContain("tarangini robotics private limited");
      expect(d.text).not.toMatch(/\[company\.|\[advisorName\]|\{\{/);
    }
    const fa = docs.find((d) => d.templateId === "founders-agreement")!;
    expect(fa.text).toContain("Meera Rao, CEO, 60%");
    expect(fa.text).toContain("Arjun Shah, CTO, 40%");
    const bank = docs.find((d) => d.templateId === "br-bank-account")!;
    expect(bank.text).toContain("Arjun Shah");
    const sig = docs.find((d) => d.templateId === "br-authorised-signatory")!;
    expect(sig.text).toContain("Meera Rao");
    // Things only the person can supply print as fill-in lines and are listed.
    const offer = docs.find((d) => d.templateId === "offer-letter")!;
    expect(offer.text).toContain(BLANK);
    expect(offer.toFill.length).toBeGreaterThan(0);
  });

  it("writes a CA/CS firm's engagement letters without empty CIN blanks", () => {
    const firm = { ...lh, companyName: "Sharma & Associates", cin: "" };
    const fctx = buildTemplateContext(firm, org);
    const pin: KitInput = { kind: "practice", founders: [] };
    for (const spec of kitFor(pin)) {
      const d = renderKitDocument(spec, load(spec.templateId), fctx, pin);
      expect(d.text, spec.templateId).not.toMatch(/CIN[: ]+_{4}/);
      expect(d.toFill).not.toContain("Cin");
      expect(leftoverTokens(d.text)).toEqual([]);
    }
  });

  it("drops the founders' agreement for a single founder", () => {
    const solo = kitFor({ kind: "founder", founders: [input.founders[0]!] });
    expect(solo.some((d) => d.templateId === "founders-agreement")).toBe(false);
  });

  it("flags leftover tokens but not signature lines", () => {
    expect(leftoverTokens("Dear [advisorName], CIN [company.cin] {{x}}")).toEqual(["{{x}}", "[advisorName]", "[company.cin]"]);
    expect(leftoverTokens("[[sign:Meera Rao|Director]]\n[optional clause] text")).toEqual([]);
  });
});

describe("identity decoding", () => {
  it("reads state, year, type and industry from a CIN", () => {
    const d = decodeIdentity("u62013ka2025ptc198421");
    expect(d).toMatchObject({ source: "cin", valid: true, state: "Karnataka", incorporationYear: 2025, companyType: "Private limited company", listed: false, industry: "Software and IT services" });
  });

  it("reads state and PAN from a GSTIN and checks the check digit", () => {
    const d = decodeIdentity("29AAKCT1234F1Z5");
    expect(d.source).toBe("gstin");
    expect(d.state).toBe("Karnataka");
    expect(d.pan).toBe("AAKCT1234F");
    expect(gstinMatchesPan("29AAKCT1234F1Z5", "AAKCT1234F")).toBe(true);
    expect(gstinMatchesPan("29AAKCT1234F1Z5", "AAKCX1234F")).toBe(false);
  });

  it("recognises an LLPIN and a PAN, and explains bad input", () => {
    expect(decodeIdentity("AAB-1234")).toMatchObject({ source: "llpin", entityType: "llp" });
    expect(decodeIdentity("AAKCT1234F")).toMatchObject({ source: "pan", valid: true });
    expect(decodeIdentity("hello").note).toMatch(/CIN/);
  });

  it("merges CIN and GSTIN details", () => {
    const m = mergeIdentities(decodeIdentity("U62013KA2025PTC198421"), decodeIdentity("29AAKCT1234F1Z5"));
    expect(m.cin).toBe("U62013KA2025PTC198421");
    expect(m.pan).toBe("AAKCT1234F");
    expect(m.incorporationYear).toBe(2025);
  });

  it("checks the legal suffix against the company type", () => {
    expect(nameSuffixHint("Tarangini Robotics", "Private limited company")).toMatch(/Private Limited/);
    expect(nameSuffixHint("Tarangini Robotics Private Limited", "Private limited company")).toBeNull();
    expect(nameSuffixHint("Tarangini Robotics Pvt Ltd", "Private limited company")).toBeNull();
  });
});

describe("kit files", async () => {
  const { buildIcs, buildZip, crc32 } = await import("./kit-files");
  it("computes standard CRC-32 and builds a readable zip", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const zip = buildZip([
      { name: "a.txt", data: new TextEncoder().encode("hello") },
      { name: "a.txt", data: new TextEncoder().encode("again") },
    ]);
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x04034b50);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain("a (2).txt");
    fs.writeFileSync(path.join(process.env.TMPDIR ?? "/tmp", "kit-test.zip"), zip);
  });
  it("writes an .ics calendar with reminders", () => {
    const ics = buildIcs("Tarangini, Pvt", [{ title: "GSTR-3B", authority: "GST", dueDate: "2026-12-20" }]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261220");
    expect(ics).toContain("DTEND;VALUE=DATE:20261221");
    expect(ics).toContain("TRIGGER:-P3D");
    expect(ics).toContain("Tarangini\\, Pvt");
  });
});
