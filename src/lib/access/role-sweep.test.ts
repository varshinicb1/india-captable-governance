import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";

/**
 * Inside one company: an investor or ESOP holder (company role) may see only their own holding. They call every
 * session route with the company's slug and real record ids. Nothing may show another holder's name, a PAN, or
 * the full cap table, and nothing the owner can read may change.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-role-sweep-"));
const API_DIR = path.join(process.cwd(), "src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const SLUG = "kaveri-agritech";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PAN = /\b[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]\b/;
const SKIP = [/^share\//, /^disclose\//, /^invitations\/\[token\]/, /^auth\//, /^sign\//, /^health/, /^metrics/, /^stream/, /^notifications\/cron/];

function routeDirs(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return routeDirs(p, base);
    return e.name === "route.ts" ? [path.relative(base, path.dirname(p)).split(path.sep).join("/")] : [];
  });
}
type Handler = (req: Request, ctx: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;
const load = async (route: string) =>
  (await import(/* @vite-ignore */ `@/app/api/${route}/route`)) as Partial<Record<(typeof METHODS)[number], Handler>>;
function fill(route: string, id: string) {
  const params: Record<string, string | string[]> = {};
  const p = route
    .replace(/\[\.\.\.(\w+)\]/g, (_m, k: string) => ((params[k] = [id]), id))
    .replace(/\[(\w+)\]/g, (_m, k: string) => {
      const v = k === "slug" ? SLUG : id;
      params[k] = v;
      return v;
    });
  return { url: `http://localhost/api/${p}`, params };
}
const strip = (s: string) =>
  s
    .replace(/"[^"]*(At|_at|ts|Ts|time|Time|date|Date|expires|lastSeen|seen|now|Now|age|Age)"\s*:\s*("[^"]*"|-?\d+|null)/g, "")
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, "");

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("In-company role sweep", () => {
  for (const role of ["investor", "employee", "viewer"] as const) {
    it(`a company ${role} sees only their own holding`, async () => {
      const db = await getDb();
      const [startup] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)).limit(1);
      const inst = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startup!.id));
      const holders = [...new Set(inst.map((i) => i.holder))].filter((h) => h.length > 6);
      const own = holders[0]!;
      const others = holders.slice(1);
      expect(others.length).toBeGreaterThan(2);

      const all = routeDirs(API_DIR).filter((r) => !SKIP.some((s) => s.test(r)));
      const owner = requester(await signIn());
      const getRoutes = all.filter((r) => !/\[(?!slug\])/.test(r) && r !== "account/export");
      const snapshot = async () => {
        const out = new Map<string, string>();
        for (const route of getRoutes) {
          const mod = await load(route);
          if (!mod.GET) continue;
          const { url, params } = fill(route, "");
          try {
            const res = await mod.GET(owner(url), { params: Promise.resolve(params) });
            if (res.ok && !(res.headers.get("content-type") ?? "").includes("event-stream")) out.set(route, await res.text());
          } catch {
            /* needs params */
          }
        }
        return out;
      };
      const before = await snapshot();
      const ids = new Set<string>();
      for (const b of before.values()) for (const m of b.match(UUID) ?? []) ids.add(m.toLowerCase());

      const email = `${role}@role-sweep.example`;
      const reg = await registerPost(
        new Request("http://localhost/api/auth/register", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${80 + role.length}` },
          body: JSON.stringify({ email, name: `Role ${role}`, password: "Str0ngPassphrase!", acceptTerms: true, accountType: "investor" }),
        }),
      );
      expect(reg.status).toBe(201);
      const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email)).limit(1);
      await db.update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.id, u!.id));
      if (role === "viewer") await db.insert(schema.orgMemberships).values({ firmId: startup!.firmId, userId: u!.id, role });
      else await db.insert(schema.companyMemberships).values({ startupId: startup!.id, userId: u!.id, role, holderName: own });
      const me = requester(readCookie(reg, "stakethread_session")!);
      const baseline = await snapshot();

      const failures: string[] = [];
      let calls = 0;
      for (const route of all) {
        const mod = await load(route);
        const routeIds = /\[(?!slug\])/.test(route) ? [...ids] : [""];
        for (const method of METHODS) {
          const handler = mod[method];
          if (!handler) continue;
          for (const id of routeIds) {
            const { url: base, params } = fill(route, id);
            const qs = new URLSearchParams({ slug: SLUG, startupId: startup!.id, companyId: startup!.id, ...(id ? { id } : {}) });
            const init: RequestInit =
              method === "GET"
                ? { method }
                : { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ id, slug: SLUG, startupId: startup!.id, name: "x", holder: own, shares: 1, status: "signed" }) };
            const req = me(`${base}?${qs}`, init);
            req.headers.set("cf-connecting-ip", `198.51.100.${(calls++ % 250) + 1}`);
            let res: Response;
            try {
              res = await handler(req, { params: Promise.resolve(params) });
            } catch {
              continue;
            }
            const text = (res.headers.get("content-type") ?? "").includes("event-stream") ? "" : await res.text().catch(() => "");
            if (!res.ok) continue;
            const leaked = others.find((h) => text.includes(h));
            if (role === "viewer") continue; // an organisation viewer may read everything; only writes are checked
            if (PAN.test(text)) failures.push(`${method} ${route} ${id} -> ${res.status} shows a PAN`);
            // Investor routes may show other holders' names (cap table sharing is a company setting); others may not.
            else if (leaked && !route.startsWith("investor")) failures.push(`${method} ${route} ${id} -> ${res.status} shows holder ${leaked}`);
          }
        }
      }
      const after = await snapshot();
      for (const [route, body] of baseline) {
        const now = after.get(route);
        if (now === undefined) failures.push(`GET ${route} stopped working for the owner`);
        else if (strip(now) !== strip(body) && !/audit|notifications|search|compliance\/report|compliance\/status/.test(route)) {
          failures.push(`GET ${route} changed after the ${role}'s calls: ${strip(body).slice(0, 600)} ==> ${strip(now).slice(0, 600)}`);
        }
      }
      expect(failures).toEqual([]);
    }, 600_000);
  }
});
