import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  CONTEXT_PATHS,
  checkBalanced,
  fieldVisible,
  numberToIndianWords,
  parseTemplateFile,
  referencedPaths,
  renderTemplate,
  rupeesInWords,
  TEMPLATE_SHELVES,
  templateLabels,
  type TemplateDef,
} from "./engine";
import { docToPlainText } from "@/components/templates/doc-body";
import { buildTemplateContext, cityFromAddress, initialValues } from "./context";
import { lookup } from "./engine";
import { runTemplateCalc } from "./calcs";
import { buildOrgTree, createsCycle, primarySignatory, type OrgMember } from "@/lib/org/types";
import type { CompanyLetterhead } from "@/lib/ops/store";

const root = path.resolve(__dirname, "../../..");
const tDir = path.join(root, "public/doc-templates/t");
const PERSON_SUFFIXES = ["_title", "_din", "_email", "_address", "_pan"];

function loadAll(): TemplateDef[] {
  return fs
    .readdirSync(tDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseTemplateFile(fs.readFileSync(path.join(tDir, f), "utf8")));
}

const letterhead = {
  id: "acme",
  companyName: "Acme Robotics Private Limited",
  cin: "U72900KA2024PTC123456",
  gstin: "29ABCDE1234F1Z5",
  registeredAddress: "14th Main, HSR Layout, Bengaluru, Karnataka 560102, India",
  email: "legal@acme.in",
  phone: "+91 80 4000 0000",
  website: "https://acme.in",
  jurisdiction: "IN",
  signatoryName: "Priya Sharma",
  signatoryTitle: "Director",
  design: undefined,
} as unknown as CompanyLetterhead;

const member = (over: Partial<OrgMember>): OrgMember => ({
  id: "m1", companyId: "acme", fullName: "Priya Sharma", designation: "Managing Director", role: "director",
  department: "", email: "", phone: "", din: "01234567", pan: "", address: "", reportsTo: null,
  isSignatory: true, signingScopes: ["all"], signingLimit: 0, signOrder: 1, appointedOn: "", updatedAt: "", ...over,
});

const org = [
  member({}),
  member({ id: "m2", fullName: "Arjun Mehta", designation: "CTO", din: "07654321", signOrder: 2, reportsTo: "m1" }),
  member({ id: "m3", fullName: "Neha Iyer", designation: "Engineer", role: "employee", isSignatory: false, signingScopes: [], din: "", reportsTo: "m2" }),
];

describe("template engine", () => {
  it("writes Indian amounts in words", () => {
    expect(numberToIndianWords(125000)).toBe("One Lakh Twenty Five Thousand");
    expect(numberToIndianWords(25000000)).toBe("Two Crore Fifty Lakh");
    expect(rupeesInWords(1000.5)).toBe("Rupees One Thousand and Fifty Paise only");
  });

  it("formats money, dates and lists, and handles conditions", () => {
    const { text, missing } = renderTemplate(
      'Pay {{amt|money}} ({{amt|words}}) on {{d|date}}.\n{{#if ok}}YES{{else}}NO{{/if}} {{#if kind == "a"}}A{{/if}}{{#unless ok}}U{{/unless}}\n{{items|list}}\n{{gone}}',
      { amt: "15 lakh", d: "2026-12-04", ok: "yes", kind: "A", items: "one\ntwo" },
    );
    expect(text).toContain("₹15,00,000 (Rupees Fifteen Lakh only) on 4 December 2026.");
    expect(text).toContain("YES A\n1. one\n2. two");
    expect(missing).toEqual(["gone"]);
  });

  it("evaluates showIf rules", () => {
    expect(fieldVisible({ key: "x", label: "x", showIf: "t" }, { t: "yes" })).toBe(true);
    expect(fieldVisible({ key: "x", label: "x", showIf: "t" }, { t: "no" })).toBe(false);
    expect(fieldVisible({ key: "x", label: "x", showIf: "t=Board meeting" }, { t: "board meeting" })).toBe(true);
    expect(fieldVisible({ key: "x", label: "x", showIf: "t!=Individual" }, { t: "Individual" })).toBe(false);
  });

  it("reads the city from an Indian address", () => {
    expect(cityFromAddress(letterhead.registeredAddress)).toBe("Bengaluru");
    expect(cityFromAddress("Plot 4, Sector 18, Gurugram 122015")).toBe("Gurugram");
  });
});

describe("org structure", () => {
  it("builds reporting trees and picks signatories", () => {
    const tree = buildOrgTree(org);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.children[0]!.children[0]!.member.fullName).toBe("Neha Iyer");
    expect(primarySignatory(org)?.fullName).toBe("Priya Sharma");
  });

  it("refuses reporting loops", () => {
    expect(createsCycle(org, "m1", "m3")).toBe(true);
    expect(createsCycle(org, "m3", "m1")).toBe(false);
    const looped = [member({ reportsTo: "m2" }), member({ id: "m2", reportsTo: "m1" })];
    expect(buildOrgTree(looped).length).toBeGreaterThan(0);
  });
});

describe("template library", () => {
  const all = loadAll();
  const ctx = buildTemplateContext(letterhead, org);

  it("is compiled and up to date", () => {
    execFileSync("node", [path.join(root, "scripts/build-templates.mjs"), "--check"], { cwd: root });
    const index = JSON.parse(fs.readFileSync(path.join(root, "public/doc-templates/index.json"), "utf8"));
    expect(index.count).toBe(all.length);
    expect(all.length).toBeGreaterThanOrEqual(60);
  });

  it("puts every template on a known shelf", () => {
    const shelves = new Set(TEMPLATE_SHELVES.map((s) => s.id));
    for (const t of all) expect(shelves.has(t.shelf), t.id).toBe(true);
  });

  for (const t of all) {
    it(`${t.id}: is well formed and renders`, () => {
      expect(checkBalanced(t.body), "unbalanced {{#if}}").toBe(true);
      const keys = new Set(t.fields.map((f) => f.key));
      expect(keys.size, "duplicate field keys").toBe(t.fields.length);
      const persons = t.fields.filter((f) => f.type === "person").map((f) => f.key);
      for (const p of referencedPaths(t.body)) {
        const ok =
          keys.has(p) ||
          (!!t.calc && p.startsWith(`${t.calc}.`)) ||
          (CONTEXT_PATHS as readonly string[]).includes(p) ||
          persons.some((k) => PERSON_SUFFIXES.some((s) => p === `${k}${s}`));
        expect(ok, `unknown placeholder {{${p}}}`).toBe(true);
      }
      for (const f of t.fields) {
        if (f.type === "select") expect(f.options?.length, `${f.key} has no options`).toBeGreaterThan(0);
        if (f.default?.startsWith("=")) {
          expect((CONTEXT_PATHS as readonly string[]).includes(f.default.slice(1)), `${f.key} default`).toBe(true);
        }
      }
      // Fill every field so required placeholders resolve.
      const values = initialValues(t, ctx, (p) => lookup(ctx, p));
      for (const f of t.fields) {
        if (!values[f.key]) {
          values[f.key] =
            f.type === "money" ? "250000" : f.type === "number" || f.type === "percent" ? "12" : f.type === "date" ? "2026-12-04" : `Sample ${f.label}`;
        }
      }
      for (const k of persons) for (const s of PERSON_SUFFIXES) values[`${k}${s}`] ??= "x";
      const { text } = renderTemplate(t.body, { ...ctx, ...values, ...runTemplateCalc(t, values, ctx).values });
      expect(text).not.toMatch(/\{\{|\}\}/);
      expect(text).not.toMatch(/\[[a-zA-Z.]+\]/);
      expect(text.length).toBeGreaterThan(300);
    });
  }

  // A brand-new workspace: placeholder company name, no CIN, address, org chart or typed values.
  // Nothing may leak as a raw [token] or a broken [[marker]]; every gap must be a labelled blank.
  const blankLetterhead = {
    ...letterhead,
    companyName: "Someone's workspace",
    cin: "",
    gstin: "",
    registeredAddress: "",
    email: "",
    phone: "",
    website: "",
    signatoryName: "",
    signatoryTitle: "",
  } as CompanyLetterhead;
  const blankCtx = buildTemplateContext(blankLetterhead, []);
  const BLANK = /\[\[blank:[^\[\]|]*\]\]/g;
  const SIGN_LINE = /^\[\[sign:[^\[\]|]*(?:\|[^\[\]|]*)?\]\]$/;

  for (const t of all) {
    it(`${t.id}: leaves no raw placeholders when details are missing`, () => {
      const values = initialValues(t, blankCtx, (p) => lookup(blankCtx, p));
      const { text } = renderTemplate(t.body, { ...blankCtx, ...values, ...runTemplateCalc(t, values, blankCtx).values }, templateLabels(t));
      const stripped = text
        .split("\n")
        .map((line) => {
          const bare = line.replace(BLANK, "").trim();
          return SIGN_LINE.test(bare) ? "" : line.replace(BLANK, "");
        })
        .join("\n");
      expect(stripped, "malformed [[marker]]").not.toMatch(/\[\[|\]\]/);
      expect(stripped, "leftover [token]").not.toMatch(/\[[A-Za-z_][\w.]*\]/);
      const plain = docToPlainText(text, blankLetterhead.companyName);
      expect(plain).not.toMatch(/\[\[|\]\]|\{\{|\}\}/);
      expect(plain).not.toMatch(/\[[A-Za-z_][\w.]*\]/);
    });
  }
});
