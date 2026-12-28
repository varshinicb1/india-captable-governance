import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/db";
import { requester, signIn } from "@/test/session";

/** Broken bodies get a 400 with a reason from every route that reads JSON, never a 500. */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-broken-input-"));
const API_DIR = path.join(process.cwd(), "src/app/api");
const SLUG = "kaveri-agritech";
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

function routes(dir = API_DIR): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return routes(p);
    return e.name === "route.ts" ? [path.relative(API_DIR, dir).split(path.sep).join("/")] : [];
  });
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const BROKEN = {
  empty: "",
  broken: "{oops",
  null: "null",
  list: "[]",
  "null character": '{"name":"A\\u0000B","fullName":"A\\u0000B","title":"A\\u0000B","meetingTitle":"A\\u0000B","email":"a@b.example","recipientLabel":"A\\u0000B","holder":"A\\u0000B"}',
};
let ip = 0;

async function call(owner: ReturnType<typeof requester>, route: string, method: string, id: string, body: string) {
  const mod = (await import(/* @vite-ignore */ `@/app/api/${route}/route`)) as Record<string, Handler | undefined>;
  const handler = mod[method];
  if (!handler) return null;
  const params: Record<string, string> = {};
  const url = route.replace(/\[(?:\.\.\.)?(\w+)\]/g, (_m, k: string) => (params[k] = k === "slug" ? SLUG : id));
  const req = owner(`http://localhost/api/${url}`, { method, headers: { "content-type": "application/json" }, body });
  req.headers.set("cf-connecting-ip", `198.51.${Math.floor(++ip / 250)}.${(ip % 250) + 1}`);
  return handler(req, { params: Promise.resolve(params) });
}

describe("Broken input", () => {
  it("never gives a 500 on any route", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const owner = requester(await signIn());
    const failures: string[] = [];
    for (const route of routes().filter((r) => !/^auth\/logout|^account$/.test(r))) {
      for (const method of ["POST", "PUT", "PATCH"]) {
        for (const [name, body] of Object.entries(BROKEN)) {
          let status: number | string | undefined;
          try {
            status = (await call(owner, route, method, crypto.randomUUID(), body))?.status;
          } catch (e) {
            status = `threw ${(e as Error).message.slice(0, 80)}`;
          }
          if (status === undefined) break;
          if (status === 500 || typeof status === "string") failures.push(`${method} ${route} (${name}): ${status}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 180_000);

  it("gives a 400 with a reason on the routes people type into", async () => {
    const owner = requester(await signIn());
    const db = await getDb();
    const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)).limit(1);
    const [inst] = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, s!.id)).limit(1);
    const targets: Array<[string, string]> = [
      ["ops/hr", "POST"], ["ops/contractors", "POST"], ["ops/contractors", "PATCH"], ["ops/boardroom", "POST"], ["ops/boardroom", "PATCH"],
      ["ops/org", "POST"], ["ops/org", "PATCH"], ["ops/documents", "POST"], ["ops/documents", "PATCH"],
      ["startups/[slug]/instruments", "POST"], ["startups/[slug]/drafts", "POST"], ["startups/[slug]/links", "POST"],
      ["instruments/[id]", "PATCH"], ["drafts/[id]", "PATCH"], ["links/[id]", "PATCH"],
    ];
    for (const [route, method] of targets) {
      for (const [name, body] of Object.entries(BROKEN)) {
        const res = (await call(owner, route, method, inst!.id, body))!;
        expect(res.status, `${method} ${route} ${name}`).toBe(400);
        expect((await res.json()).error, `${method} ${route} ${name}`).toMatch(/\w{3,}/);
      }
    }
  }, 60_000);
});
