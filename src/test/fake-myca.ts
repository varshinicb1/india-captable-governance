import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import errors from "@/lib/books/contract/errors.json";
import overview from "@/lib/books/contract/overview.json";
import release2 from "@/lib/books/contract/release-2.json";
import { isStateCode, validateGstin } from "@/lib/billing/gst";

/**
 * A stand-in for MyCA, built from the contract's example files. It checks the pass the way MyCA must (issuer,
 * audience, key, 60-second life, one use, path company = pass company) so a mistake on our side fails here.
 * Test and local-preview use only: it holds everything in memory.
 */

type Jwk = crypto.webcrypto.JsonWebKey & { kid?: string };
export interface FakePass {
  iss: string; aud: string; sub: string; name: string; email: string; company: string; role: string; amr: string[]; jti: string; iat: number; exp: number;
  /** Only on the many-client call, in place of company and role. */
  companies?: Array<{ id: string; role: string }>;
}
interface FakePreview { token: string; sub: string; businessId: string; name: string; args: unknown; draftId?: string; done?: boolean }
export interface FakeDraft {
  id: string; key: string; businessId: string; state: string; name: string; args: unknown; summary: string; blockers: string[];
  preparedBy: { kind: string; name: string; sub?: string }; sources: Array<{ kind: string; sha256: string; label: string }>; note: string; createdAt: string;
  postedBy: string | null; postedAt: string | null; droppedReason: string;
}
type Example = { preview: { summary: string; effects: string[]; figures: Record<string, unknown> }; reply: string };
export type FakeMode = "up" | "down" | "slow" | "bad-pass-once" | "bad-pass" | "busy" | "two-step" | "forbidden";

export class FakeMyca {
  mode: FakeMode = "up";
  /** Refuse the next setup answers with this 400 code. */
  refuse: { code: string; message?: string } | null = null;
  /** Answer 200 with setup unfinished for this reason. */
  unfinished: string | null = null;
  overview: Record<string, unknown> = structuredClone(overview);
  /** company id -> business id */
  links = new Map<string, string>();
  linkBodies: Record<string, unknown>[] = [];
  /** business id -> the GSTIN those books already hold */
  gstins = new Map<string, string>();
  consented = new Set<string>();
  consentBodies: Record<string, unknown>[] = [];
  revoked: Array<{ sub: string; company: string; role: string }> = [];
  passes: FakePass[] = [];
  calls: string[] = [];
  tokens = new Map<string, FakePass>();
  /** Query name -> `data`, in place of the contract's example. */
  answers = new Map<string, unknown>();
  /** Stored papers, by company and mark. */
  papers = new Map<string, Buffer>();
  keepPaper(businessId: string, bytes: Buffer): string {
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    this.papers.set(`${businessId}/${sha256}`, bytes);
    return sha256;
  }
  /** Every query's name and args, in order. */
  queries: Array<{ name: string; args: unknown }> = [];
  /** Refuse the next business calls this way. */
  refuseBusiness: { status: number; code: string; hint?: string } | null = null;
  /** Answer the next previews with these reasons and no token. An empty list is MyCA's "details were missing". */
  blockers: string[] | null = null;
  /** What the next previews say, when it isn't the contract's example. */
  previewSays: { summary: string; effects: string[]; figures: Record<string, unknown> } | null = null;
  /** What the next confirms answer, when it isn't the contract's example. */
  confirmSays: string | null = null;
  /** Post the next confirm, then lose the answer, like a dropped connection. */
  dropConfirmAnswer = false;
  posted: Array<{ name: string; args: unknown; by: string }> = [];
  drafts: FakeDraft[] = [];
  uploads: Array<{ name: string; content: string; sha256: string }> = [];
  /** POST /v1/link/overview: company id -> counts. A company that isn't here has none, like MyCA today. */
  needsYou = new Map<string, unknown>();
  /** The one waiting preview each person has, and those already posted. */
  private previews = new Map<string, FakePreview>();
  /** Codes of previews that a newer one took the place of. */
  private replaced = new Set<string>();
  private jtis = new Set<string>();
  private server: http.Server;
  url = "";

  constructor(private jwks: () => Promise<{ keys: Jwk[] }>) {
    this.server = http.createServer((req, res) => void this.handle(req, res));
  }

  async start(port = 0) {
    await new Promise<void>((r) => this.server.listen(port, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  async stop() {
    this.server.closeAllConnections();
    await new Promise((r) => this.server.close(r));
  }
  reset() {
    this.mode = "up";
    this.refuse = null;
    this.unfinished = null;
    this.overview = structuredClone(overview);
    this.links.clear();
    this.gstins.clear();
    this.consented.clear();
    this.linkBodies = [];
    this.consentBodies = [];
    this.revoked = [];
    this.passes = [];
    this.calls = [];
    this.tokens.clear();
    this.answers.clear();
    this.papers.clear();
    this.queries = [];
    this.blockers = null;
    this.previewSays = null;
    this.uploads = [];
    this.needsYou.clear();
    this.refuseBusiness = null;
    this.dropConfirmAnswer = false;
    this.confirmSays = null;
    this.posted = [];
    this.drafts = [];
    this.previews.clear();
  }

  /** The calls a session token opens: one business, one person. Shapes are MyCA's own examples (contract/release-2.json). */
  private business(method: string, businessId: string, rest: string, pass: FakePass, body: Record<string, unknown>): [number, unknown] | "lost" {
    const refuse = (code: string): [number, unknown] => {
      const r = (release2.refusals as Record<string, { status: number; hint?: string }>)[code]!;
      return [r.status, { ok: false, error: code, ...(r.hint ? { hint: r.hint } : {}) }];
    };
    if (this.links.get(pass.company) !== businessId) return [404, { ok: false, error: "NOT_FOUND" }];
    if (!this.consented.has(pass.sub)) return [403, { code: "CONSENT_REQUIRED" }];
    if (this.refuseBusiness) return [this.refuseBusiness.status, { ok: false, error: this.refuseBusiness.code, hint: this.refuseBusiness.hint }];
    const says = (name: string) => this.previewSays ?? (release2.changes as Record<string, Example>)[name]?.preview ?? { summary: `${name} is ready.`, effects: [], figures: {} };
    const preview = (name: string, args: unknown, draftId?: string): object => {
      if (this.blockers?.length === 0) return release2.missingDetails;
      if (this.blockers) return { reply: `I did not post anything, because:\n· ${this.blockers.join("\n· ")}`, tools: [], posted: false, blocked: true, preview: { blockers: this.blockers, summary: "", effects: [], figures: {} } };
      const token = crypto.randomBytes(6).toString("hex");
      // One waiting preview for each person: a new one takes the place of the last.
      for (const [key, p] of this.previews) if (p.sub === pass.sub && !p.done) {
        this.previews.delete(key);
        this.replaced.add(key);
      }
      this.previews.set(token, { token, sub: pass.sub, businessId, name, args, draftId });
      const p = says(name);
      return { reply: `${p.summary}${release2.awaitingReplyEnd.replace("{token}", token)}`, tools: [], posted: false, awaitingConfirmation: true, preview: { token, tool: name, ...p } };
    };
    const shown = (d: FakeDraft) => {
      const { key: _key, businessId: _b, ...draft } = d;
      return { ...draft, preparedBy: { kind: d.preparedBy.kind, name: d.preparedBy.name } };
    };
    const name = String(body.name);
    if (rest === "query") {
      this.queries.push({ name, args: body.args });
      const reads = release2.reads as Record<string, unknown>;
      if (!this.answers.has(name) && !(name in reads)) return refuse("NOT_QUERYABLE");
      const data = this.answers.has(name) ? this.answers.get(name) : reads[name];
      // MyCA puts this one beside "ok", not inside "data".
      return [200, name === "list_owner_entries" ? { ok: true, ...(data as object) } : { ok: true, data }];
    }
    if (rest === "uploads") {
      const content = String(body.content);
      const sha256 = crypto.createHash("sha256").update(content).digest("hex");
      this.uploads.push({ name, content, sha256 });
      return [200, { ok: true, sha256, bytes: Buffer.byteLength(content) }];
    }
    if (rest === "propose") {
      const owners = ["record_opening_balance", "record_owner_money", "correct_owner_entry", "check_owner_entries", "set_business_address"].includes(name) || (body.args as { kind?: string }).kind === "owner";
      if (owners && pass.role === "staff") return refuse("OWNER_OR_CA_ONLY");
      if (name === "import_bank" && !(body.args as { documentSha256?: string }).documentSha256) return refuse("IMPORT_NEEDS_UPLOAD");
      return [200, preview(name, body.args)];
    }
    if (rest === "confirm") {
      const p = this.previews.get(String(body.token));
      if (!p || p.sub !== pass.sub || p.businessId !== businessId) {
        const older = this.replaced.has(String(body.token));
        return [200, { reply: older ? "That code is for an older preview." : "A confirmation needs the code from its preview.", tools: [], posted: false, error: older ? "TOKEN_MISMATCH" : "TOKEN_REQUIRED" }];
      }
      const reply = this.confirmSays ?? (release2.changes as Record<string, Example>)[p.name]?.reply ?? `Posted ${p.name}.`;
      if (p.done) return [200, { reply, tools: [], posted: true, confirmed: true, replayed: true }];
      const draft = this.drafts.find((d) => d.id === p.draftId);
      if (draft && draft.state !== "open") return [200, { reply: "That draft is no longer open.", tools: [], posted: false, blocked: true }];
      p.done = true;
      this.posted.push({ name: p.name, args: p.args, by: pass.sub });
      if (draft) Object.assign(draft, { state: "posted", postedBy: pass.name, postedAt: new Date().toISOString() });
      if (this.dropConfirmAnswer) {
        this.dropConfirmAnswer = false;
        return "lost";
      }
      return [200, { reply, tools: [{ name: p.name, result: { ok: true } }], posted: true, confirmed: true }];
    }
    const mine = this.drafts.filter((d) => d.businessId === businessId);
    if (rest === "drafts" && method === "POST") {
      const known = mine.find((d) => d.key === body.key);
      if (known) return [200, { ok: true, draft: shown(known), existing: true }];
      if (mine.filter((d) => d.state === "open").length >= 200) return refuse("DRAFTS_FULL");
      const draft = this.addDraft({ businessId, key: String(body.key), name, args: body.args, sources: (body.sources ?? []) as FakeDraft["sources"], note: String(body.note ?? ""), preparedBy: { kind: "person", name: pass.name, sub: pass.sub }, summary: says(name).summary });
      return [200, { ok: true, draft: shown(draft) }];
    }
    if (rest.startsWith("drafts?")) {
      const q = new URLSearchParams(rest.slice(7));
      const open = mine.filter((d) => d.state === (q.get("state") ?? "open"));
      const at = q.get("cursor") ? open.findIndex((d) => `${d.createdAt}|${d.id}` === q.get("cursor")) + 1 : 0;
      const page = open.slice(at, at + Number(q.get("limit") ?? 50));
      const last = page.at(-1);
      return [200, { ok: true, drafts: page.map(shown), next: last && at + page.length < open.length ? `${last.createdAt}|${last.id}` : null }];
    }
    const one = /^drafts\/([^/]+)(\/preview)?$/.exec(rest);
    if (one) {
      const draft = mine.find((d) => d.id === one[1]);
      if (!draft || (draft.state !== "open" && one[2] === undefined)) return refuse("DRAFT_NOT_FOUND");
      if (one[2]) return [200, draft.state === "open" ? { ...preview(draft.name, draft.args, draft.id), draft: shown(draft) } : { reply: "That draft is no longer open.", tools: [], posted: false, blocked: true, draft: shown(draft) }];
      if (!body.reason) return refuse("REASON_REQUIRED");
      if (pass.role === "staff" && draft.preparedBy.sub !== pass.sub) return refuse("NOT_YOUR_DRAFT");
      Object.assign(draft, { state: "dropped", droppedReason: String(body.reason) });
      return [200, { ok: true, draft: shown(draft) }];
    }
    return [403, { code: "LINKED_SESSION_SCOPE" }];
  }

  /** Puts a draft in MyCA directly, newest first, the way another person or an agent would. */
  addDraft(d: Pick<FakeDraft, "businessId" | "name" | "args" | "summary"> & Partial<FakeDraft>): FakeDraft {
    const draft: FakeDraft = {
      id: `drf_${crypto.randomBytes(8).toString("hex")}`, key: crypto.randomUUID(), state: "open", blockers: [], preparedBy: { kind: "person", name: "Farah Ali" },
      sources: [], note: "", createdAt: new Date(Date.now() - this.drafts.length).toISOString(), postedBy: null, postedAt: null, droppedReason: "", ...d,
    };
    this.drafts.unshift(draft);
    return draft;
  }

  private async verify(header: string | undefined): Promise<FakePass | null> {
    const jwt = /^Link (.+)$/.exec(header ?? "")?.[1];
    const [h, p, s] = jwt?.split(".") ?? [];
    if (!h || !p || !s) return null;
    const head = JSON.parse(Buffer.from(h, "base64url").toString()) as { alg: string; kid: string };
    const jwk = (await this.jwks()).keys.find((k) => k.kid === head.kid);
    if (head.alg !== "RS256" || !jwk) return null;
    const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
    if (!crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), key, Buffer.from(s, "base64url"))) return null;
    const pass = JSON.parse(Buffer.from(p, "base64url").toString()) as FakePass;
    const now = Math.floor(Date.now() / 1000);
    if (pass.iss !== "https://stakethread.mldynamic.com" || pass.aud !== "myca-link") return null;
    if (pass.exp - pass.iat > 60 || pass.exp < now - 30 || pass.iat > now + 30) return null;
    if (this.jtis.has(pass.jti)) return null;
    this.jtis.add(pass.jti);
    this.passes.push(pass);
    return pass;
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const path = req.url ?? "";
    this.calls.push(`${req.method} ${path}`);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const fail = (code: string) => {
      const e = errors.find((x) => x.code === code)!;
      send(e.status, { code });
    };
    if (this.mode === "slow") return;
    if (this.mode === "down") return fail("INTERNAL");
    if (this.mode === "busy") return fail("RATE_LIMITED");
    const body = chunks.length ? (JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>) : {};

    if (path === "/v1/me/consent") {
      const pass = this.tokens.get((req.headers.authorization ?? "").replace("Bearer ", ""));
      if (!pass) return fail("BAD_PASS");
      this.consentBodies.push(body);
      this.consented.add(pass.sub);
      return send(200, { ok: true });
    }

    const b = /^\/v1\/businesses\/([^/]+)\/(.+)$/.exec(path);
    if (b) {
      const holder = this.tokens.get((req.headers.authorization ?? "").replace("Bearer ", ""));
      if (!holder) return fail("BAD_PASS");
      const doc = /^documents\/([0-9a-f]{64})$/.exec(b[2]!);
      if (doc) {
        const bytes = this.links.get(holder.company) === b[1] ? this.papers.get(`${b[1]}/${doc[1]}`) : undefined;
        if (!bytes) return send(404, { code: "NOT_FOUND" });
        res.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": "attachment" });
        return void res.end(bytes);
      }
      const answer = this.business(req.method ?? "", b[1]!, b[2]!, holder, body);
      return answer === "lost" ? void req.socket.destroy() : send(...answer);
    }

    const pass = await this.verify(req.headers.authorization);
    if (!pass || this.mode === "bad-pass" || this.mode === "bad-pass-once") {
      if (this.mode === "bad-pass-once") this.mode = "up";
      return fail("BAD_PASS");
    }
    if (this.mode === "forbidden") return send(403, { code: "NOT_ALLOWED" });
    if (this.mode === "two-step" && !pass.amr.includes("mfa")) return fail("PASS_NEEDS_TWO_STEP");
    if (path === "/v1/link/revoke") {
      this.revoked.push({ sub: pass.sub, company: pass.company, role: pass.role });
      return send(200, { ok: true });
    }
    if (path === "/v1/link/overview") {
      if (!pass.companies || pass.company || pass.role) return fail("BAD_PASS");
      return send(200, { ok: true, overviews: pass.companies.map((c) => {
        const businessId = this.links.get(c.id);
        return businessId ? { ...this.overview, companyId: c.id, businessId, ...(this.needsYou.has(c.id) ? { needsYou: this.needsYou.get(c.id) } : {}) } : { companyId: c.id, error: "COMPANY_NOT_LINKED" };
      }) });
    }
    if (!["owner", "accountant", "staff"].includes(pass.role)) return fail("BAD_PASS");
    if (path === "/v1/link/session") {
      const businessId = this.links.get(pass.company);
      if (!businessId) return fail("COMPANY_NOT_LINKED");
      const accessToken = `fake-token-${crypto.randomUUID()}`;
      this.tokens.set(accessToken, pass);
      return send(200, { accessToken, expiresIn: 900, businessId, role: pass.role, consent: this.consented.has(pass.sub) });
    }
    const m = /^\/v1\/link\/companies\/([^/]+)(\/overview)?$/.exec(path);
    if (!m || m[1] !== pass.company) return fail("BAD_PASS");
    const businessId = this.links.get(pass.company);
    if (m[2]) {
      if (!businessId) return fail("COMPANY_NOT_LINKED");
      if (!this.consented.has(pass.sub)) return fail("CONSENT_REQUIRED");
      return send(200, { ...this.overview, companyId: pass.company, businessId });
    }
    if (pass.role !== "owner") return fail("BAD_PASS");
    if (req.method === "DELETE") {
      this.links.delete(pass.company);
      return send(200, { status: "unlinked" });
    }
    if (["entityType", "gstScheme", "deductsTds", "pf", "esi"].some((k) => body[k] === undefined) || (body.deductsTds && !body.tan)) return send(422, { code: "VALIDATION" });
    if (this.refuse) return send(400, this.refuse);
    if (!isStateCode(body.state)) return send(400, { code: "INVALID_STATE_CODE" });
    if (body.gstin && !validateGstin(String(body.gstin)).ok) return send(400, { code: "INVALID_GSTIN" });
    if (body.gstin === "36TAKEN0000D1ZJ") return fail("ALREADY_LINKED");
    this.linkBodies.push(body);
    const id = businessId ?? crypto.randomUUID();
    this.links.set(pass.company, id);
    if (body.gstin) this.gstins.set(id, String(body.gstin));
    if (body.gstin === "") this.gstins.delete(id);
    const problem = this.unfinished ?? (body.gstScheme === "none" && this.gstins.has(id) ? "GST_SCHEME_CONFLICT" : null);
    if (problem) return send(200, { businessId: id, status: "linked", setupComplete: false, setupError: problem });
    return send(200, { businessId: id, status: "linked", setupComplete: true });
  }
}

export function newLinkKeyPem(): string {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) as string;
}
