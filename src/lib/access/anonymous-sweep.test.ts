import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";

/**
 * Calls every API route handler with no session and checks nothing private comes back.
 * Any new route that forgets its guard fails here.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-anon-sweep-"));

// Routes that are meant to answer signed-out visitors.
const PUBLIC = new Set([
  "health",
  "health/live",
  "health/ready",
  "auth/me",
  "auth/google",
  "auth/google/callback",
  "auth/logout",
  "share/[token]",
  "disclose/[token]",
  "invitations/[token]",
  "billing/webhook",
  "billing/plans",
  "metrics",
  // E-sign: the random signing token is the key; the route returns only that signer's document.
  "sign/[token]",
  "client-error",
  // Echoes a well-formed portal path into a manifest; no lookups, no data.
  "client-portal/manifest",
]);

function routeFiles(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return routeFiles(p, base);
    return e.name === "route.ts" ? [path.relative(base, path.dirname(p)).split(path.sep).join("/")] : [];
  });
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Signed-out access sweep", () => {
  const apiDir = path.join(process.cwd(), "src/app/api");
  const routes = routeFiles(apiDir).filter((r) => !PUBLIC.has(r));

  it.each(routes)("%s refuses signed-out callers", async (route) => {
    const mod = (await import(/* @vite-ignore */ `@/app/api/${route}/route`)) as Record<string, unknown>;
    const params: Record<string, string> = {};
    for (const m of route.matchAll(/\[(\w+)\]/g)) params[m[1]!] = m[1] === "slug" ? "kaveri-agritech" : "00000000-0000-0000-0000-000000000000";
    const url = `http://localhost/api/${route.replace(/\[(\w+)\]/g, (_, k: string) => params[k]!)}?company=mldynamic`;
    for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"]) {
      const handler = mod[method] as ((req: Request, ctx: unknown) => Promise<Response>) | undefined;
      if (!handler) continue;
      const init: RequestInit = { method, headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.9" } };
      if (method !== "GET" && method !== "DELETE") init.body = "{}";
      const res = await handler(new Request(url, init), { params: Promise.resolve(params) });
      // Signed-out callers get 401/403/404 (or 400/405/429 before any lookup); never a 2xx with data.
      expect(res.status, `${method} /api/${route} returned ${res.status}`).toBeGreaterThanOrEqual(400);
      if (res.status === 400) {
        const body = await res.text();
        expect(body, `${method} /api/${route}`).not.toMatch(/ML Dynamic|Vidyuth|Kaveri/i);
      }
    }
  });
});

describe("Page guard check", () => {
  // Pages that load data must check the session first. Public-by-design pages are listed here.
  const PUBLIC_PAGES = new Set(["share/[token]", "disclose/[token]", "sign/[token]"]);
  const DATA_IMPORT = /from "@\/lib\/(queries|ops|filings|registers|files|billing\/service)|getDb\(|listCompanies\(/;
  const GUARD = /requirePage\w+|getPageSession|validateSessionToken|verifySessionToken|resolveBillingContext/;

  function pages(dir: string, base = dir): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "api" ? [] : pages(p, base);
      return e.name === "page.tsx" ? [path.relative(base, path.dirname(p)).split(path.sep).join("/")] : [];
    });
  }

  const appDir = path.join(process.cwd(), "src/app");
  const unguarded = pages(appDir).filter((route) => {
    if (PUBLIC_PAGES.has(route)) return false;
    const src = fs.readFileSync(path.join(appDir, route, "page.tsx"), "utf8");
    return DATA_IMPORT.test(src) && !GUARD.test(src);
  });

  it("every page that loads data checks who is signed in", () => {
    expect(unguarded).toEqual([]);
  });
});
