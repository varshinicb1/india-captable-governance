import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import errors from "@/lib/books/contract/errors.json";
import overview from "@/lib/books/contract/overview.json";
import { isStateCode, validateGstin } from "@/lib/billing/gst";

/**
 * A stand-in for MyCA, built from the contract's example files. It checks the pass the way MyCA must (issuer,
 * audience, key, 60-second life, one use, path company = pass company) so a mistake on our side fails here.
 * Test and local-preview use only: it holds everything in memory.
 */

type Jwk = crypto.webcrypto.JsonWebKey & { kid?: string };
export interface FakePass {
  iss: string; aud: string; sub: string; name: string; email: string; company: string; role: string; amr: string[]; jti: string; iat: number; exp: number;
}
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
