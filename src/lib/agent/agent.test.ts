import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn, SEED_EMAIL } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import * as SEC from "@/app/api/security/[...path]/route";
import { POST as MCP, GET as MCP_GET } from "@/app/mcp/route";
import { POST as OAUTH } from "@/app/oauth/[...path]/route";
import { GET as PRM } from "@/app/.well-known/oauth-protected-resource/[[...path]]/route";
import { GET as ASM } from "@/app/.well-known/oauth-authorization-server/[[...path]]/route";
import { GET as V1 } from "@/app/api/v1/[...path]/route";
import { consentToken, isAllowedRedirectUri, isCimdClientId, redirectMatches, getClient } from "./oauth";

const BASE = "http://localhost";
const SLUG = "kaveri-agritech";
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-agent-"));
const pp = (p: string[]) => ({ params: Promise.resolve({ path: p }) });
const oauth = (action: string, init: RequestInit) => OAUTH(new Request(`${BASE}/oauth/${action}`, init), pp([action]));
const form = (body: Record<string, string>, extra: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "198.51.100.30", ...extra },
  body: new URLSearchParams(body).toString(),
});

let rpcId = 0;
async function mcp(token: string | null, method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  const res = await MCP(
    new Request(`${BASE}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "cf-connecting-ip": "198.51.100.31", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
    }),
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as { result?: Record<string, unknown>; error?: { code: number; message: string } }) : null };
}
const callTool = async (token: string, name: string, args: Record<string, unknown>) => {
  const r = await mcp(token, "tools/call", { name, arguments: args });
  return r.json!.result as { content: Array<{ text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean };
};

let owner: ReturnType<typeof requester>;
let ownerId = "";
let firmId = "";
const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const REDIRECT = "http://localhost:6274/callback";

async function connect(clientId: string, opts: { drafts?: boolean; state?: string } = {}) {
  const fields = { client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, resource: `${BASE}/mcp`, state: opts.state ?? "s1", scope: "" };
  const consent = consentToken([ownerId, fields.client_id, fields.redirect_uri, fields.code_challenge, fields.resource, fields.state, fields.scope]);
  const res = await OAUTH(
    owner(`${BASE}/oauth/approve`, form({ ...fields, consent, org: firmId, decision: "allow", ...(opts.drafts ? { allow_drafts: "yes" } : {}) }, { origin: BASE })),
    pp(["approve"]),
  );
  return res;
}

async function tokensFor(clientId: string, drafts = false) {
  const res = await connect(clientId, { drafts });
  expect(res.status).toBe(303);
  const loc = new URL(res.headers.get("location")!);
  expect(loc.searchParams.get("iss")).toBe(BASE);
  const code = loc.searchParams.get("code")!;
  const tok = await oauth("token", form({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier, resource: `${BASE}/mcp` }));
  expect(tok.status).toBe(200);
  return { code, ...((await tok.json()) as { access_token: string; refresh_token: string; scope: string; expires_in: number }) };
}

async function registerClientId(): Promise<string> {
  const r = await oauth("register", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.32" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [REDIRECT] }) });
  expect(r.status).toBe(201);
  return ((await r.json()) as { client_id: string }).client_id;
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  process.env.APP_BASE_URL = BASE;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  const db = await getDb();
  owner = requester(await signIn());
  const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, SEED_EMAIL)).limit(1);
  ownerId = u!.id;
  await db.update(schema.workspaceUsers).set({ mfaEnabled: true }).where(eq(schema.workspaceUsers.id, ownerId));
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)).limit(1);
  firmId = s!.firmId;
  const [m] = await db
    .select()
    .from(schema.orgMemberships)
    .where(and(eq(schema.orgMemberships.userId, ownerId), eq(schema.orgMemberships.firmId, firmId), inArray(schema.orgMemberships.role, ["owner", "admin"])))
    .limit(1);
  expect(m).toBeTruthy();
}, 90_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("OAuth rules", () => {
  it("allows only safe redirect URIs and client metadata URLs", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:1234/cb")).toBe(true);
    expect(isAllowedRedirectUri("http://evil.example/cb")).toBe(false);
    expect(isAllowedRedirectUri("javascript:alert(1)")).toBe(false);
    expect(isAllowedRedirectUri("com.example.app:/cb")).toBe(true);
    expect(redirectMatches(["http://localhost/cb"], "http://localhost:9999/cb")).toBe(true);
    expect(redirectMatches(["https://a.example/cb"], "https://a.example/cb2")).toBe(false);
    expect(isCimdClientId("https://claude.ai/oauth/claude-code-client-metadata")).toBe(true);
    expect(isCimdClientId("https://127.0.0.1/x.json")).toBe(false);
    expect(isCimdClientId("https://localhost/x.json")).toBe(false);
    expect(isCimdClientId("http://example.com/x.json")).toBe(false);
  });

  it("publishes discovery metadata", async () => {
    const prm = (await (await PRM(new Request(`${BASE}/.well-known/oauth-protected-resource/mcp`))).json()) as Record<string, unknown>;
    expect(prm.resource).toBe(`${BASE}/mcp`);
    expect(prm.authorization_servers).toEqual([BASE]);
    const asm = (await (await ASM(new Request(`${BASE}/.well-known/oauth-authorization-server`))).json()) as Record<string, unknown>;
    expect(asm.code_challenge_methods_supported).toEqual(["S256"]);
    expect(asm.client_id_metadata_document_supported).toBe(true);
    const openapi = await V1(new Request(`${BASE}/api/v1/openapi.json`), pp(["openapi.json"]));
    expect(openapi.status).toBe(200);
    expect(((await openapi.json()) as { openapi: string }).openapi).toBe("3.1.0");
  });

  it("accepts a client metadata document only when it names itself", async () => {
    const id = "https://client.example.com/meta.json";
    const good = async () => new Response(JSON.stringify({ client_id: id, client_name: "Example", redirect_uris: [REDIRECT] }), { status: 200 });
    const c = await getClient(id, good);
    expect(c?.name).toBe("Example");
    const id2 = "https://client.example.com/other.json";
    const lying = async () => new Response(JSON.stringify({ client_id: "https://evil.example/x", redirect_uris: [REDIRECT] }), { status: 200 });
    await expect(getClient(id2, lying)).rejects.toThrow(/doesn't match/);
  });

  it("refuses an oversized client metadata document without reading it all", async () => {
    const id = "https://client.example.com/huge.json";
    const huge = async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < 100; i++) c.enqueue(new Uint8Array(1024).fill(32)); c.close(); } }), { status: 200 });
    await expect(getClient(id, huge)).rejects.toThrow(/too large/);
  });

  it("rejects unsafe registrations", async () => {
    const r = await oauth("register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["http://evil.example/cb"] }) });
    expect(r.status).toBe(400);
  });
});

describe("Connecting an assistant", () => {
  it("needs a same-origin form post and the right PKCE verifier; a code works once", async () => {
    const clientId = await registerClientId();
    const fields = { client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, resource: `${BASE}/mcp`, state: "s1", scope: "" };
    const consent = consentToken([ownerId, clientId, REDIRECT, challenge, fields.resource, "s1", ""]);
    const noOrigin = await OAUTH(owner(`${BASE}/oauth/approve`, form({ ...fields, consent, org: firmId, decision: "allow" })), pp(["approve"]));
    expect(noOrigin.headers.get("location")).toContain("error=expired");
    const forged = await OAUTH(owner(`${BASE}/oauth/approve`, form({ ...fields, consent: "1.abc", org: firmId, decision: "allow" }, { origin: BASE })), pp(["approve"]));
    expect(forged.headers.get("location")).toContain("error=expired");

    const ok = await connect(clientId);
    const code = new URL(ok.headers.get("location")!).searchParams.get("code")!;
    const wrong = await oauth("token", form({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: "x".repeat(43) }));
    expect(wrong.status).toBe(400);
    // The code was spent by the failed attempt too: it can't be retried.
    const again = await oauth("token", form({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier }));
    expect(again.status).toBe(400);
  });

  it("declining sends the person back with access_denied", async () => {
    const clientId = await registerClientId();
    const fields = { client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, resource: `${BASE}/mcp`, state: "s9", scope: "" };
    const consent = consentToken([ownerId, clientId, REDIRECT, challenge, fields.resource, "s9", ""]);
    const res = await OAUTH(owner(`${BASE}/oauth/approve`, form({ ...fields, consent, org: firmId, decision: "deny" }, { origin: BASE })), pp(["approve"]));
    const loc = new URL(res.headers.get("location")!);
    expect(loc.searchParams.get("error")).toBe("access_denied");
    expect(loc.searchParams.get("state")).toBe("s9");
  });
});

describe("MCP server", () => {
  it("asks unauthenticated callers to sign in, with resource metadata", async () => {
    const r = await mcp(null, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`);
    expect((await MCP_GET()).status).toBe(405);
  });

  it("serves legacy and modern clients, reads only its organisation and audits cap table reads", async () => {
    const clientId = await registerClientId();
    const t = await tokensFor(clientId);
    expect(t.scope).not.toContain("drafts:write");
    expect(t.expires_in).toBeLessThanOrEqual(3600);

    const init = await mcp(t.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect((init.json!.result as { protocolVersion: string }).protocolVersion).toBe("2025-06-18");
    const tools = await mcp(t.access_token, "tools/list");
    expect((tools.json!.result!.tools as Array<{ name: string }>).map((x) => x.name)).toContain("get_cap_table");

    const modern = await mcp(t.access_token, "server/discover", { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "server/discover" });
    expect(modern.json!.result!.supportedVersions).toContain("2026-07-28");
    expect(modern.json!.result!.resultType).toBe("complete");
    const bad = await mcp(t.access_token, "tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "1900-01-01" } });
    expect(bad.json!.error!.code).toBe(-32022);

    const list = await callTool(t.access_token, "list_companies", {});
    expect(JSON.stringify(list.structuredContent)).toContain(SLUG);
    const cap = await callTool(t.access_token, "get_cap_table", { company: SLUG });
    expect(cap.isError).toBeFalsy();
    expect(((cap.structuredContent as { data: unknown[] }).data ?? []).length).toBeGreaterThan(0);
    expect(cap.content[0]!.text).not.toMatch(/[A-Z]{5}[0-9]{4}[A-Z]/); // no PAN

    const db = await getDb();
    const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)).limit(1);
    const entries = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.startupId, s!.id));
    expect(entries.some((e) => e.action === "agent.read")).toBe(true);

    // Drafting wasn't allowed on this connection.
    const draft = await callTool(t.access_token, "draft_board_paper", { company: SLUG, type: "board_notice" });
    expect(draft.isError).toBe(true);
  });

  it("another organisation's key can't see these companies", async () => {
    const reg = await registerPost(
      new Request(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.91" },
        body: JSON.stringify({ email: "agent-outsider@example.com", name: "Olga Outsider", password: "Agent-Test-Passphrase-1234", acceptTerms: true, organisationName: "Outsider Org" }),
      }),
    );
    expect(reg.status).toBe(201);
    const outsider = requester(readCookie(reg, "stakethread_session")!);
    // Keys need a proven email address.
    await (await getDb()).update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.email, "agent-outsider@example.com"));
    const key = await SEC.POST(
      outsider(`${BASE}/api/security/api-keys`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Outsider key", scopes: ["companies:read", "captable:read"] }) }),
      pp(["api-keys"]),
    );
    const { token } = (await key.json()) as { token: string };
    expect(key.status).toBe(201);
    const cap = await callTool(token, "get_cap_table", { company: SLUG });
    expect(cap.isError).toBe(true);
    expect(cap.content[0]!.text).toMatch(/No company/);
    const list = await callTool(token, "list_companies", {});
    expect(JSON.stringify(list.structuredContent)).not.toContain(SLUG);
  });

  it("saves drafts only as unreviewed drafts, rotates refresh tokens and ends on reuse", async () => {
    const clientId = await registerClientId();
    const t = await tokensFor(clientId, true);
    expect(t.scope).toContain("drafts:write");
    const draft = await callTool(t.access_token, "draft_board_paper", { company: SLUG, type: "board_resolution", allottee: "Test Fund", instrument: "Series A CCPS" });
    expect(draft.isError).toBeFalsy();
    const id = (draft.structuredContent as { draftId: string }).draftId;
    const db = await getDb();
    const [row] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, id)).limit(1);
    expect(row!.status).toBe("draft");
    expect(row!.generator).toBe("ai-connector");
    expect(row!.body).toContain("DRAFT FOR QUALIFIED HUMAN REVIEW");

    const r1 = await oauth("token", form({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: clientId }));
    expect(r1.status).toBe(200);
    const t2 = (await r1.json()) as { access_token: string; refresh_token: string };
    // The old access token stops; the new one works.
    expect((await mcp(t.access_token, "tools/list")).status).toBe(401);
    expect((await mcp(t2.access_token, "tools/list")).status).toBe(200);
    // Replaying the old refresh token ends the whole connection.
    const replay = await oauth("token", form({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: clientId }));
    expect(replay.status).toBe(400);
    expect((await mcp(t2.access_token, "tools/list")).status).toBe(401);
  });

  it("lists and disconnects connections from Security settings, and needs two-step verification", async () => {
    const clientId = await registerClientId();
    const t = await tokensFor(clientId);
    const list = await SEC.GET(owner(`${BASE}/api/security/ai-connections?org=${firmId}`), pp(["ai-connections"]));
    const { connections } = (await list.json()) as { connections: Array<{ id: string; clientName: string }> };
    expect(connections.length).toBeGreaterThan(0);
    const mine = connections[0]!;
    const del = await SEC.DELETE(owner(`${BASE}/api/security/ai-connections/${mine.id}?org=${firmId}`, { method: "DELETE" }), pp(["ai-connections", mine.id]));
    expect(del.status).toBe(200);

    const t2 = await tokensFor(clientId);
    const db = await getDb();
    await db.update(schema.workspaceUsers).set({ mfaEnabled: false }).where(eq(schema.workspaceUsers.id, ownerId));
    const blocked = await mcp(t2.access_token, "tools/list");
    expect(blocked.status).toBe(403);
    await db.update(schema.workspaceUsers).set({ mfaEnabled: true }).where(eq(schema.workspaceUsers.id, ownerId));
    expect((await mcp(t.access_token, "tools/list")).status).toBe(401);
  });
});
