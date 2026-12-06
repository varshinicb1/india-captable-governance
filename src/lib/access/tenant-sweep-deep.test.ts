import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";

/**
 * Deeper cross-tenant sweep than tenant-sweep.test.ts. That suite puts the other organisation's ids in the
 * path only. Many routes take the company or record in the query string or the JSON body instead
 * (?companyId=, ?org=, { startupId }, { clientId } ...), so here an outsider calls EVERY session route,
 * with the seeded organisation's ids injected under all the usual parameter names, then:
 *  1. no response may contain the seeded organisation's company or firm names, and
 *  2. nothing the seeded owner can read may have changed afterwards (catches blind cross-tenant writes).
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-tenant-deep-"));
const API_DIR = path.join(process.cwd(), "src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const SLUG = "kaveri-agritech";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const VICTIM = /kaveri|nilgiri|sutra payments|orbital loom|dhanu climate|mehta & kulkarni|ananya/i;
const ID_KEYS = [
  "id",
  "companyId",
  "company",
  "startupId",
  "startup",
  "firmId",
  "org",
  "orgId",
  "clientId",
  "client",
  "fileId",
  "documentId",
  "meetingId",
  "envelopeId",
  "userId",
  "memberId",
  "requestId",
  "recordId",
  "assignmentId",
  "linkId",
  "employeeId",
  "grantId",
  "instrumentId",
];

// Token-addressed and sign-in routes have their own suites; logout/revoke would end the outsider's session.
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

function fill(route: string, id: string): { url: string; params: Record<string, string | string[]> } {
  const params: Record<string, string | string[]> = {};
  const p = route.replace(/\[\.\.\.(\w+)\]/g, (_m, k: string) => {
    params[k] = [id];
    return id;
  }).replace(/\[(\w+)\]/g, (_m, k: string) => {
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

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Deep cross-tenant sweep (query + body ids)", () => {
  it("never lets another organisation read or change the seeded organisation's records", async () => {
    const all = routeDirs(API_DIR).filter((r) => !SKIP.some((s) => s.test(r)));
    const owner = requester(await signIn());

    // 1. Owner's view of every readable route, and every id it shows.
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
          // routes that need parameters
        }
      }
      return out;
    };
    const before = await snapshot();
    const ids = new Set<string>();
    for (const body of before.values()) for (const m of body.match(UUID) ?? []) ids.add(m.toLowerCase());
    expect(ids.size).toBeGreaterThan(10);
    const sample = [...ids];

    // 2. Outsider in their own organisation.
    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.78" },
        body: JSON.stringify({
          email: "outsider@tenant-deep.example",
          name: "Omar Outsider",
          password: "Str0ngPassphrase!",
          acceptTerms: true,
          organisationName: "Outsider Deep Advisors",
        }),
      }),
    );
    expect(reg.status).toBe(201);
    const outsider = requester(readCookie(reg, "stakethread_session")!);

    const failures: string[] = [];
    let calls = 0;
    const limited = new Set<string>();
    for (const route of all) {
      const mod = await load(route);
      for (const method of METHODS) {
        const handler = mod[method];
        if (!handler) continue;
        for (const id of sample) {
          const { url: base, params } = fill(route, id);
          const qs = new URLSearchParams(ID_KEYS.map((k) => [k, id]));
          qs.set("slug", SLUG);
          const url = `${base}?${qs}`;
          const bodyObj: Record<string, unknown> = Object.fromEntries(ID_KEYS.map((k) => [k, id]));
          Object.assign(bodyObj, { slug: SLUG, ids: [id], companyIds: [id], name: "x", title: "x", status: "done", action: "approve" });
          const init: RequestInit =
            method === "GET" ? { method } : { method, body: JSON.stringify(bodyObj), headers: { "content-type": "application/json" } };
          let res: Response;
          try {
            const req = outsider(url, init);
            req.headers.set("cf-connecting-ip", `198.51.100.${(calls++ % 250) + 1}`);
            res = await handler(req, { params: Promise.resolve(params) });
          } catch (e) {
            continue; // a crash is not a leak; other suites cover 500s
          }
          const text = (res.headers.get("content-type") ?? "").includes("event-stream") ? "" : await res.text().catch(() => "");
          if (res.status === 429) limited.add(route);
          if (VICTIM.test(text)) failures.push(`${method} ${route} id=${id} -> ${res.status} leaked ${text.match(VICTIM)?.[0]}`);
        }
      }
    }

    // A rate limit would hide a leak behind a 429; only the per-account export cap may answer one.
    for (const r of limited) if (!/^(account\/export|billing\/access-code|notifications\/test)$/.test(r)) failures.push(`${r} answered 429 during the sweep`);
    // 3. Did anything of the seeded organisation change?
    const after = await snapshot();
    for (const [route, body] of before) {
      const now = after.get(route);
      if (now === undefined) failures.push(`GET ${route} stopped working for the owner`);
      else if (strip(now) !== strip(body) && !/audit|notifications|search|compliance\/report|compliance\/status/.test(route)) {
        failures.push(`GET ${route} changed after the outsider's calls`);
      }
    }
    expect(failures).toEqual([]);
  }, 600_000);
});
