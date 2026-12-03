import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";

/**
 * Cross-tenant sweep: a signed-in user from another organisation calls every route that takes
 * a company slug or a record id, using the seeded organisation's real slugs and ids. Nothing may
 * succeed and nothing of the other organisation may appear in the response. A new route that
 * forgets to scope by organisation fails here (OWASP ASVS 4.2.1, IDOR / BOLA).
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-tenant-sweep-"));
const API_DIR = path.join(process.cwd(), "src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const SLUG = "kaveri-agritech";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

// Token-addressed routes are tested by their own suites (a token, not a session, grants access).
const SKIP = [/^share\//, /^disclose\//, /^invitations\/\[token\]/, /^auth\//, /^sign\//];

function routeDirs(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return routeDirs(p, base);
    return e.name === "route.ts" ? [path.relative(base, path.dirname(p)).split(path.sep).join("/")] : [];
  });
}

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function load(route: string): Promise<Partial<Record<(typeof METHODS)[number], Handler>>> {
  return (await import(/* @vite-ignore */ `@/app/api/${route}/route`)) as Partial<Record<(typeof METHODS)[number], Handler>>;
}

const params = (p: Record<string, string>) => ({ params: Promise.resolve(p) });

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Cross-tenant route sweep", () => {
  it("never lets another organisation read or change the seeded organisation's records", async () => {
    const all = routeDirs(API_DIR).filter((r) => !SKIP.some((s) => s.test(r)));
    const slugRoutes = all.filter((r) => r.includes("[slug]"));
    const idRoutes = all.filter((r) => !r.includes("[slug]") && /\[(id|userId|fileId)\]/.test(r));
    expect(slugRoutes.length).toBeGreaterThan(5);

    // 1. Collect real ids owned by the seeded organisation.
    const owner = requester(await signIn());
    const ids = new Set<string>();
    for (const route of slugRoutes.filter((r) => !/\[(id|userId|fileId)\]/.test(r))) {
      const mod = await load(route);
      if (!mod.GET) continue;
      const url = `http://localhost/api/${route.replace("[slug]", SLUG)}`;
      const res = await mod.GET(owner(url), params({ slug: SLUG }));
      if (res.ok) for (const m of (await res.text()).match(UUID) ?? []) ids.add(m.toLowerCase());
    }
    for (const route of ["org/members", "org/invitations"]) {
      const mod = await load(route);
      if (!mod.GET) continue;
      const res = await mod.GET(owner(`http://localhost/api/${route}`), params({}));
      if (res.ok) for (const m of (await res.text()).match(UUID) ?? []) ids.add(m.toLowerCase());
    }
    expect(ids.size).toBeGreaterThan(5);
    const sample = [...ids].slice(0, 40);

    // 2. An outsider with their own organisation.
    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.77" },
        body: JSON.stringify({
          email: "outsider@tenant-sweep.example",
          name: "Olivia Outsider",
          password: "Sweep-Test-Passphrase-71",
          acceptTerms: true,
          organisationName: "Outsider Advisors",
        }),
      }),
    );
    expect(reg.status).toBe(201);
    const outsider = requester(readCookie(reg, "stakethread_session")!);

    const failures: string[] = [];
    const check = async (label: string, run: () => Promise<Response>) => {
      const res = await run();
      const body = await res.text();
      if (res.status < 400) failures.push(`${label} -> ${res.status}`);
      else if (/kaveri/i.test(body)) failures.push(`${label} -> leaked data in ${res.status}`);
    };
    const body = JSON.stringify({ name: "x", role: "viewer", holder: "x", shares: 1, status: "signed" });

    for (const route of slugRoutes) {
      const mod = await load(route);
      const idsForRoute = /\[(id|userId|fileId)\]/.test(route) ? sample.slice(0, 8) : [""];
      for (const method of METHODS) {
        const handler = mod[method];
        if (!handler) continue;
        for (const id of idsForRoute) {
          const p: Record<string, string> = { slug: SLUG, id, userId: id, fileId: id };
          const url = `http://localhost/api/${route.replace("[slug]", SLUG).replace(/\[(id|userId|fileId)\]/g, id)}`;
          const init: RequestInit = method === "GET" || method === "DELETE" ? { method } : { method, body, headers: { "content-type": "application/json" } };
          await check(`${method} ${route} ${id}`, () => handler(outsider(url, init), params(p)));
        }
      }
    }

    for (const route of idRoutes) {
      const mod = await load(route);
      for (const method of METHODS) {
        const handler = mod[method];
        if (!handler) continue;
        for (const id of sample) {
          const p: Record<string, string> = { id, userId: id, fileId: id };
          const url = `http://localhost/api/${route.replace(/\[(id|userId|fileId)\]/g, id)}`;
          const init: RequestInit = method === "GET" || method === "DELETE" ? { method } : { method, body, headers: { "content-type": "application/json" } };
          await check(`${method} ${route} ${id}`, () => handler(outsider(url, init), params(p)));
        }
      }
    }

    expect(failures).toEqual([]);
  }, 240_000);
});
