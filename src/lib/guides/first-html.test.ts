import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_INFO_ROUTES } from "@/lib/brand/public-routes";

const APP = path.join(process.cwd(), "src/app");
const hasLoading = (dir: string) => fs.existsSync(path.join(APP, dir, "loading.tsx"));
const parents = (route: string) => route.split("/").map((_, i, all) => all.slice(0, i + 1).join("/"));

function pageDirs(dir = APP): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "api" ? [] : pageDirs(p);
    return e.name === "page.tsx" ? [path.relative(APP, dir).split(path.sep).join("/")] : [];
  });
}

describe("loading screens", () => {
  it("never cover a public page, whose text must be visible in the first HTML", () => {
    const covered = ["/", ...PUBLIC_INFO_ROUTES].filter((r) => parents(r === "/" ? "" : r).some(hasLoading));
    expect(covered).toEqual([]);
  });

  it("cover every page that needs a sign-in", () => {
    const missing = pageDirs().filter((dir) => {
      if (dir === "" || PUBLIC_INFO_ROUTES.has(`/${dir}`)) return false;
      const src = fs.readFileSync(path.join(APP, dir, "page.tsx"), "utf8");
      return /requirePage\w+|getPageSession/.test(src) && !parents(dir).some(hasLoading);
    });
    expect(missing, "add a loading.tsx that re-exports @/components/brand/AppLoading").toEqual([]);
  });
});
