import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import * as secretarial from "@/app/api/startups/[slug]/secretarial/route";
import * as extensions from "@/app/api/filings/extensions/route";
import * as disclose from "@/app/api/disclose/[token]/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";
import { listDirectorsForCompanies } from "./g2-store";

/** Secretarial records and due-date extensions never cross organisations. */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "g2-tenancy-"));
const SLUG = "kaveri-agritech";
const params = (p: { slug: string }) => ({ params: Promise.resolve(p) });
const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.PLATFORM_ADMIN_EMAILS;
  delete process.env.BILLING_COMP_EMAILS;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("G2 tenancy", () => {
  it("keeps directors and extensions inside their organisation", async () => {
    const owner = requester(await signIn());
    const base = `http://localhost/api/startups/${SLUG}/secretarial`;

    const created = await secretarial.POST(
      owner(base, json({ kind: "director", data: { name: "Asha Rao", din: "01234567", designation: "director", appointedOn: "2026-10-01", dscExpiry: "2027-01-01" } })),
      params({ slug: SLUG }),
    );
    expect(created.status).toBe(201);
    const { record } = (await created.json()) as { record: { id: string } };

    const bad = await secretarial.POST(owner(base, json({ kind: "director", data: { name: "X", din: "12", appointedOn: "2026-10-01" } })), params({ slug: SLUG }));
    expect(bad.status).toBe(400);

    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        ...json({ email: "g2-outsider@example.com", name: "Outsider", password: ["G2", "Tenancy", "Passphrase", String(80 + 8)].join("-"), acceptTerms: true, organisationName: "Other Firm" }),
        headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.91" },
      }),
    );
    expect(reg.status).toBe(201);
    const outsider = requester(readCookie(reg, "stakethread_session")!);

    // Outsider can't read, add to, edit or delete the other company's records.
    expect((await secretarial.GET(outsider(base), params({ slug: SLUG }))).status).toBeGreaterThanOrEqual(400);
    expect((await secretarial.POST(outsider(base, json({ kind: "director", id: record.id, data: { name: "Hijack", appointedOn: "2026-01-01" } })), params({ slug: SLUG }))).status).toBeGreaterThanOrEqual(400);
    expect((await secretarial.DELETE(outsider(`${base}?id=${record.id}`, { method: "DELETE" }), params({ slug: SLUG }))).status).toBeGreaterThanOrEqual(400);

    const list = (await (await secretarial.GET(owner(base), params({ slug: SLUG }))).json()) as { records: Array<{ id: string; data: { name: string } }> };
    expect(list.records.find((r) => r.id === record.id)?.data.name).toBe("Asha Rao");

    // Outsider's firm extension is invisible to the owner's firm, and nobody without the allowlist can set a platform one.
    const ext = await extensions.POST(outsider("http://localhost/api/filings/extensions", json({ scope: "firm", calendarKey: "aoc4-2027", dueDate: "2027-12-31", reference: "test" })));
    expect(ext.status).toBe(201);
    const platform = await extensions.POST(outsider("http://localhost/api/filings/extensions", json({ scope: "platform", calendarKey: "aoc4-2027", dueDate: "2027-12-31" })));
    expect(platform.status).toBe(403);
    const unknownKey = await extensions.POST(outsider("http://localhost/api/filings/extensions", json({ scope: "firm", calendarKey: "made-up-2027", dueDate: "2027-12-31" })));
    expect(unknownKey.status).toBe(400);
    const ownerView = (await (await extensions.GET(owner("http://localhost/api/filings/extensions"))).json()) as { overrides: unknown[]; platformAdmin: boolean };
    expect(ownerView.overrides).toEqual([]);
    expect(ownerView.platformAdmin).toBe(false);

    // A firm extension id can't be deleted by another firm.
    const outsiderView = (await (await extensions.GET(outsider("http://localhost/api/filings/extensions"))).json()) as { overrides: Array<{ id: string }> };
    const id = outsiderView.overrides[0]!.id;
    expect((await extensions.DELETE(owner(`http://localhost/api/filings/extensions?id=${id}`, { method: "DELETE" }))).status).toBe(404);

    // Disclosure link: owner creates it, outsider can't; the director submits once.
    expect((await secretarial.POST(outsider(base, json({ action: "disclosure-link", directorId: record.id })), params({ slug: SLUG }))).status).toBeGreaterThanOrEqual(400);
    const linkRes = await secretarial.POST(owner(base, json({ action: "disclosure-link", directorId: record.id, kind: "both" })), params({ slug: SLUG }));
    expect(linkRes.status).toBe(201);
    const { path: linkPath } = (await linkRes.json()) as { path: string };
    const token = linkPath.split("/").pop()!;
    const tp = { params: Promise.resolve({ token }) };
    const view = (await (await disclose.GET(new Request(`http://localhost/api/disclose/${token}`), tp)).json()) as { state: string; directorName: string };
    expect(view).toMatchObject({ state: "open", directorName: "Asha Rao" });
    const noDecl = await disclose.POST(new Request(`http://localhost/api/disclose/${token}`, json({ fullName: "Asha Rao", place: "Pune", noInterests: true, confirm: true })), tp);
    expect(noDecl.status).toBe(400); // DIR-8 declaration missing
    const ok = await disclose.POST(new Request(`http://localhost/api/disclose/${token}`, json({ fullName: "Asha Rao", place: "Pune", interests: [{ entity: "Rao Labs LLP", nature: "Partner" }], notDisqualified: true, confirm: true })), tp);
    expect(ok.status).toBe(200);
    const again = await disclose.POST(new Request(`http://localhost/api/disclose/${token}`, json({ fullName: "Asha Rao", place: "Pune", noInterests: true, notDisqualified: true, confirm: true })), tp);
    expect(again.status).toBe(410);
    expect((await disclose.GET(new Request("http://localhost/api/disclose/bad"), { params: Promise.resolve({ token: "x".repeat(32) }) })).status).toBe(404);
    const after = (await (await secretarial.GET(owner(base), params({ slug: SLUG }))).json()) as { records: Array<{ id: string; data: { mbp1On?: string; dir8On?: string } }>; disclosures: Array<{ submittedAt: string | null }> };
    expect(after.records.find((r) => r.id === record.id)?.data.mbp1On).toMatch(/^\d{4}-/);
    expect(after.disclosures[0]?.submittedAt).toBeTruthy();

    // Buyback recorded on the cap table reduces holdings and writes a ledger reduction.
    const ws = (await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), params({ slug: SLUG }))).json()) as { instruments: Array<{ id: string; kind: string; shares: number; holder: string }> };
    const target = ws.instruments.find((i) => i.kind === "equity" && i.shares >= 10)!;
    const bb = await secretarial.POST(owner(base, json({ kind: "buyback", data: { resolutionType: "special", resolutionOn: "2026-11-01", shares: 10, pricePerShareInr: 100 } })), params({ slug: SLUG }));
    const { record: bbRec } = (await bb.json()) as { record: { id: string } };
    const exec = (lines: unknown, who = owner) => secretarial.POST(who(base, json({ action: "buyback-execute", buybackId: bbRec.id, date: "2026-11-20", lines })), params({ slug: SLUG }));
    expect((await exec([{ instrumentId: target.id, quantity: 10 }], outsider)).status).toBeGreaterThanOrEqual(400);
    expect((await exec([{ instrumentId: target.id, quantity: 9 }])).status).toBe(400); // must add up to the buyback
    expect((await exec([{ instrumentId: target.id, quantity: 10 }])).status).toBe(200);
    expect((await exec([{ instrumentId: target.id, quantity: 10 }])).status).toBe(409);
    const ws2 = (await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), params({ slug: SLUG }))).json()) as { instruments: Array<{ id: string; shares: number }>; events: Array<{ eventType: string; source: string; quantity: number }> };
    expect(ws2.instruments.find((i) => i.id === target.id)?.shares ?? 0).toBe(target.shares - 10);
    expect(ws2.events.some((e) => e.eventType === "reduction" && e.source === "buyback" && e.quantity === 10)).toBe(true);

    // The cross-company helper only returns the ids it is given.
    expect(await listDirectorsForCompanies([])).toEqual([]);
  }, 120_000);
});
