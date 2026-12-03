import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { DELETE as accountDelete } from "@/app/api/account/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-account-delete-test-"));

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

const json = { "content-type": "application/json" };
const PASSWORD = "Str0ngPassphrase!";

async function register(email: string, name: string, organisationName: string) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.8.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, name, password: PASSWORD, acceptTerms: true, organisationName }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

const deleteAccount = (as: ReturnType<typeof requester>) =>
  accountDelete(
    as("http://localhost/api/account", { method: "DELETE", headers: json, body: JSON.stringify({ password: PASSWORD, confirm: "DELETE" }) }),
  );

async function canSignIn(email: string) {
  const res = await loginPost(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
  return res.ok;
}

describe("Account deletion", () => {
  it("lets the only owner of an empty organisation delete their account", async () => {
    const me = await register("solo.owner@outside.example", "Solo Owner", "Solo Labs");
    const res = await deleteAccount(me);
    expect(res.status).toBe(200);
    expect(await canSignIn("solo.owner@outside.example")).toBe(false);
  });

});
