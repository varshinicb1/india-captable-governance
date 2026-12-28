import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A loading.tsx makes Next send 200 before the page has run, so a page that then says "not found" can no longer
 * answer 404. Pages that look something up must not sit under one.
 */
const APP = join(process.cwd(), "src/app");
const pages = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : []));

function loadingAbove(page: string): string | null {
  for (let d = dirname(page); d.startsWith(APP); d = dirname(d)) if (existsSync(join(d, "loading.tsx"))) return relative(APP, join(d, "loading.tsx"));
  return null;
}

describe("pages that don't exist answer 404", () => {
  it("has no loading screen above a page that can say not found", () => {
    const bad = pages(APP)
      .filter((p) => /notFound\(|requirePage(Startup|Ops)Access|requirePageBooks/.test(readFileSync(p, "utf8")) || p.includes("["))
      .map((p) => [relative(APP, p), loadingAbove(p)])
      .filter(([, l]) => l);
    expect(bad).toEqual([]);
  });
});
