import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import { RESERVED_FIRM_SLUGS } from "@/lib/client-portal/rules";
import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";
import { SITE_URL } from "@/lib/site";
import { BOARD_FORMAT_IDS, boardFormat } from "./board-formats";
import { annualDates, estimateFcGprFee, estimateMcaFee, EXTENSION, fcGprDue, isDate, mgt14Due, pas3Due } from "./calc";
import { GUIDE_PATHS, type GuideId } from "./paths";
import { guideMetadata, GUIDES, HOME_GUIDES, RESOLUTION_GUIDES } from "./registry";

const root = process.cwd();
const ids = Object.keys(GUIDE_PATHS) as GuideId[];
const pageFile = (id: GuideId) => path.join(root, "src/app", GUIDE_PATHS[id], "page.tsx");

async function html(id: GuideId): Promise<string> {
  const mod = (await import(/* @vite-ignore */ pageFile(id))) as { default: () => React.ReactNode };
  return renderToStaticMarkup(createElement(mod.default));
}

describe("guide pages are wired up", () => {
  it("has a page, its own title and description, and its own address for each guide", async () => {
    expect(new Set(ids.map((id) => GUIDES[id].title)).size).toBe(ids.length);
    expect(new Set(ids.map((id) => GUIDES[id].description)).size).toBe(ids.length);
    for (const id of ids) {
      const { metadata } = await import(/* @vite-ignore */ pageFile(id));
      expect(metadata, id).toEqual(guideMetadata(id));
      expect(metadata.alternates.canonical).toBe(GUIDE_PATHS[id]);
      expect(`${GUIDES[id].title} · Stakethread`.length, id).toBeLessThanOrEqual(62);
      expect(GUIDES[id].description.length, id).toBeLessThanOrEqual(165);
    }
  });

  it("is in the sitemap, allowed by robots, and never a firm's portal address", () => {
    const urls = sitemap().map((u) => u.url);
    const rules = [robots().rules].flat();
    const blocked = rules.flatMap((r) => [r.disallow ?? []].flat());
    for (const id of ids) {
      expect(urls).toContain(`${SITE_URL}${GUIDE_PATHS[id]}`);
      expect(blocked.filter((b) => b !== "/" && GUIDE_PATHS[id].startsWith(b))).toEqual([]);
    }
    expect(RESERVED_FIRM_SLUGS.has("guides")).toBe(true);
  });

  it("is covered by the layout check", () => {
    const script = fs.readFileSync(path.join(root, "scripts/overflow-audit.mjs"), "utf8");
    expect([...script.matchAll(/"(\/guides\/[^"]+)"/g)].map((m) => m[1])).toEqual(Object.values(GUIDE_PATHS));
  });

  it("can be reached from the home page, directly or through the resolutions hub", async () => {
    expect([...HOME_GUIDES, ...RESOLUTION_GUIDES].sort()).toEqual([...ids].sort());
    const hub = await html("resolutions");
    for (const id of RESOLUTION_GUIDES) expect(hub).toContain(`href="${GUIDE_PATHS[id]}"`);
  });
});

describe("every guide holds the parts it must", () => {
  it.each(ids)("%s", async (id) => {
    const page = await html(id);
    expect(page.match(/<h1/g)).toHaveLength(1);
    // One button into the app, sources, a line for the reviewer, related guides and pricing.
    expect(page.match(/btn-primary/g)).toHaveLength(1);
    const button = page.match(/<a [^>]*btn-primary[^>]*>/)![0];
    expect(button).toContain('href="/auth?mode=register&amp;next=');
    expect(page).toMatch(/target="_blank" rel="noopener"/);
    expect(page).toContain("Checked by (CA or company secretary)");
    expect(page).toContain('href="/pricing"');
    for (const r of GUIDES[id].related) expect(page).toContain(`href="${GUIDE_PATHS[r]}"`);
    // In-page links land on something.
    for (const m of page.matchAll(/href="#([\w-]+)"/g)) expect(page, m[1]).toContain(`id="${m[1]}"`);
    // No template code, unfilled markers or promises about search results.
    expect(page).not.toMatch(/\{\{|\[\[|undefined|NaN/);
    expect(page).not.toMatch(/rank (first|higher|#1)|top of google/i);
  });

  it("leaves the reviewer blank until someone has really checked it", () => {
    for (const id of ids) if (GUIDES[id].checkedBy) expect(GUIDES[id].checkedBy).toMatchObject({ name: expect.stringMatching(/\S/), membership: expect.stringMatching(/\S/), date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it("marks calculated fees as estimates", async () => {
    expect(await html("lateFees")).toContain("This is an estimate.");
    expect(await html("fcGpr")).toContain("This is an estimate.");
  });
});

describe("board formats", () => {
  it.each(BOARD_FORMAT_IDS)("%s reads as a finished format for a board meeting", (id) => {
    const { text } = boardFormat(id);
    expect(text).toContain("AT ITS MEETING HELD ON");
    expect(text).not.toContain("BY CIRCULATION");
    expect(text).toContain("RESOLVED THAT");
    expect(text).toContain("Certified true copy");
    expect(text).not.toMatch(/\{\{|\}\}|\[\[|\]\]/);
  });
});

describe("dates", () => {
  it("agree with the app's own calendar for an AGM on 30 September", () => {
    const cal = statutoryDeadlines("2026-04-01", "2026-12-31", { gst: false, payroll: false });
    const due = (k: string) => cal.find((d) => d.key === k)!.dueDate;
    expect(annualDates("2026-09-30")).toEqual({ aoc4: due("aoc4-2026"), mgt7: due("mgt7-2026") });
  });
  it("count 15 days for a private placement and 30 for everything else", () => {
    expect(pas3Due("2027-01-05", "private-placement")).toBe("2027-01-20");
    expect(pas3Due("2027-01-05", "other")).toBe("2027-02-04");
    expect(mgt14Due("2027-01-05")).toBe("2027-02-04");
    expect(fcGprDue("2027-01-05")).toBe("2027-02-04");
  });
  it("rejects half-typed and impossible dates", () => {
    for (const bad of ["", "2026", "0002-01-01", "2026-02-30", "20266-01-01"]) expect(isDate(bad), bad).toBe(false);
    expect(isDate("2028-02-29")).toBe(true);
  });
});

describe("fee estimates", () => {
  const annual = { form: "AOC-4", due: "2026-10-29", capital: 100_000, extendedYear: true } as const;
  it("charges nothing extra for FY 2025-26 up to the extended date, then counts from the original one", () => {
    expect(estimateMcaFee({ ...annual, filed: EXTENSION.aoc4 })).toMatchObject({ additional: 0, total: 300 });
    expect(estimateMcaFee({ ...annual, filed: "2027-01-01" })).toMatchObject({ daysLate: 64, additional: 6400, total: 6700 });
    expect(estimateMcaFee({ ...annual, form: "MGT-7A", due: "2026-11-29", filed: EXTENSION.mgt7 })).toMatchObject({ additional: 0 });
    expect(estimateMcaFee({ ...annual, form: "MGT-7", due: "2026-11-29", filed: "2027-02-01" })).toMatchObject({ daysLate: 64, additional: 6400 });
  });
  it("charges ₹100 a day in other years and multiples for other forms", () => {
    expect(estimateMcaFee({ form: "AOC-4", due: "2025-10-29", filed: "2026-01-31", capital: 100_000 })).toMatchObject({ daysLate: 94, additional: 9400, total: 9700 });
    expect(estimateMcaFee({ form: "MGT-14", due: "2026-01-01", filed: "2026-01-31", capital: 500_000 })).toMatchObject({ additional: 800, total: 1200 });
    expect(estimateMcaFee({ form: "ADT-1", due: "2026-01-01", filed: "2026-01-16", capital: 500_000 })).toMatchObject({ additional: 400 });
  });
  it("uses the higher table for repeated late PAS-3 only", () => {
    const late = { due: "2026-01-01", filed: "2026-01-20", capital: 500_000, repeat: true } as const;
    expect(estimateMcaFee({ form: "PAS-3", ...late })?.additional).toBe(1200);
    expect(estimateMcaFee({ form: "MGT-14", ...late })?.additional).toBe(800);
  });
  it("follows the RBI formula for FC-GPR and stops at three years", () => {
    expect(estimateFcGprFee({ issued: "2027-01-05", filed: "2027-02-04", amount: 1e7 })).toMatchObject({ daysLate: 0, fee: 0 });
    // Due 4 Feb, filed 20 May: 4 months is 0.34 of a year. 7,500 + 0.025% x 5 crore x 0.34 = 11,750, rounded up to 11,800.
    expect(estimateFcGprFee({ issued: "2027-01-05", filed: "2027-05-20", amount: 5e7 })).toMatchObject({ due: "2027-02-04", fee: 11_800 });
    expect(estimateFcGprFee({ issued: "2020-01-05", filed: "2027-05-20", amount: 1e7 })?.fee).toBeNull();
    expect(estimateFcGprFee({ issued: "2027-01-05", filed: "2027-05-20", amount: 0 })).toBeNull();
  });
});
