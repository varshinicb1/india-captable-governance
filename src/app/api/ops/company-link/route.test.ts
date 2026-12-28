import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getDb } from "@/db";
import { saveMemberAccess } from "@/lib/access/member-access";
import { assignOpsCompanyToFirm } from "@/lib/access/ops-guard";
import { resolveCompany } from "@/lib/ops/company-link";
import { createCompany } from "@/lib/ops/store";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { POST } from "./route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-company-link-api-"));
beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const choose = (who: Person, companyId: string, startupId: string) =>
  POST(who.req("http://localhost/api/ops/company-link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyId, startupId }) }));

it("lets a person say which cap table a shared name belongs to, within their own organisation", async () => {
  const firm = await makeFirm("Choice firm");
  const away = await makeFirm("Away firm");
  const [a, b] = [await makeStartup(firm.id, "Twin Labs"), await makeStartup(firm.id, "Twin Labs")];
  const foreign = await makeStartup(away.id, "Twin Labs");
  const ops = await createCompany({ companyName: "Twin Labs", domain: "", jurisdiction: "IN", cin: "" });
  await assignOpsCompanyToFirm(ops.id, firm.id);
  const owner = await makePerson({ name: "Owner", org: { firmId: firm.id, role: "owner" } });
  const outsider = await makePerson({ name: "Outsider", org: { firmId: away.id, role: "owner" } });
  const viewer = await makePerson({ name: "Viewer", org: { firmId: firm.id, role: "viewer" } });
  const limited = await makePerson({ name: "Limited", org: { firmId: firm.id, role: "admin" } });
  await saveMemberAccess({ firmId: firm.id, userId: limited.id, granted: [], revoked: [], companyIds: [b.id], updatedBy: "test" });

  expect(await resolveCompany(ops.id)).toMatchObject({ startupId: null, several: true });
  expect((await choose(outsider, ops.id, foreign.id)).status).toBe(404);
  expect([403, 404]).toContain((await choose(viewer, ops.id, a.id)).status);
  expect((await choose(limited, ops.id, a.id)).status).toBe(404);
  // The match decides who may open the profile, so someone limited to some companies can't make it, even for their own.
  expect((await choose(limited, ops.id, b.id)).status).toBe(404);
  expect((await choose(owner, ops.id, foreign.id)).status).toBe(404);
  expect((await resolveCompany(ops.id)).startupId).toBeNull();
  expect((await choose(owner, ops.id, b.id)).status).toBe(200);
  expect((await resolveCompany(ops.id)).startupId).toBe(b.id);
});

it("only someone who works on every company can change a match", async () => {
  const firm = await makeFirm("Match firm");
  const mine = await makeStartup(firm.id, "Solo Labs");
  const other = await makeStartup(firm.id, "Solo Labs Two");
  const ops = await createCompany({ companyName: "Solo Labs", domain: "", jurisdiction: "IN", cin: "" });
  await assignOpsCompanyToFirm(ops.id, firm.id);
  const limited = await makePerson({ name: "Limited", org: { firmId: firm.id, role: "admin" } });
  await saveMemberAccess({ firmId: firm.id, userId: limited.id, granted: [], revoked: [], companyIds: [mine.id, other.id], updatedBy: "test" });
  expect((await resolveCompany(ops.id)).startupId).toBe(mine.id);
  expect((await choose(limited, ops.id, other.id)).status).toBe(403);
  expect((await resolveCompany(ops.id)).startupId).toBe(mine.id);
});
