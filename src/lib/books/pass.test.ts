import crypto from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { newLinkKeyPem } from "@/test/fake-myca";
import { GET as jwksRoute } from "@/app/.well-known/jwks.json/route";
import example from "./contract/pass.json";
import { publicJwks, signPass } from "./pass";
import { booksRole } from "./roles";
import type { CompanyRole, OrgRole } from "@/lib/access/rbac";

let current = "";
let next = "";
beforeAll(() => {
  current = newLinkKeyPem();
  next = newLinkKeyPem();
});
afterEach(() => vi.unstubAllEnvs());

const person = { userId: example.sub, name: example.name, email: example.email, mfa: true };
const read = (jwt: string) => jwt.split(".").slice(0, 2).map((p) => JSON.parse(Buffer.from(p, "base64url").toString()));

describe("signed pass", () => {
  it("has exactly the contract's fields, lives 60 seconds and verifies against the published key", async () => {
    vi.stubEnv("MYCA_LINK_PRIVATE_KEY", current);
    vi.stubEnv("MYCA_LINK_NEXT_KEY", next);
    const jwt = await signPass({ person, company: example.company, role: "owner" }, new Date(example.iat * 1000));
    const [head, body] = read(jwt);
    expect(Object.keys(body).sort()).toEqual(Object.keys(example).sort());
    expect({ ...body, jti: example.jti }).toEqual(example);
    const { keys } = await (await jwksRoute()).json();
    expect(keys).toHaveLength(2);
    expect(new Set(keys.map((k: { kid: string }) => k.kid)).size).toBe(2);
    for (const k of keys) expect(Object.keys(k).sort()).toEqual(["alg", "e", "kid", "kty", "n", "use"]);
    const key = crypto.createPublicKey({ key: keys.find((k: { kid: string }) => k.kid === head.kid), format: "jwk" });
    const [h, p, s] = jwt.split(".");
    expect(head.alg).toBe("RS256");
    expect(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), key, Buffer.from(s!, "base64url"))).toBe(true);
  });

  it("never repeats its one-use id, and only claims MFA when the person used it", async () => {
    vi.stubEnv("MYCA_LINK_PRIVATE_KEY", current);
    const make = async () => read(await signPass({ person: { ...person, mfa: false }, company: example.company, role: "staff" }))[1];
    const [a, b] = [await make(), await make()];
    expect(a.jti).not.toBe(b.jti);
    expect(a.amr).toEqual([]);
  });

  it("can't sign without a key, and publishes an empty set", async () => {
    vi.stubEnv("MYCA_LINK_PRIVATE_KEY", "");
    await expect(signPass({ person, company: example.company, role: "owner" })).rejects.toThrow();
    expect(await publicJwks()).toEqual({ keys: [] });
  });
});

describe("booksRole", () => {
  const role = (orgRole: OrgRole | null, companyRole: CompanyRole | null = null, extra: Partial<Parameters<typeof booksRole>[0]> = {}) =>
    booksRole({ orgRole, companyRole, revoked: [], assigned: false, ...extra });

  it("follows the contract's table", () => {
    expect(role("owner")).toBe("owner");
    expect(role("admin")).toBe("owner");
    expect(role(null, "company_admin")).toBe("owner");
    expect(role(null, "founder")).toBe("owner");
    expect(role("finance")).toBe("staff");
    for (const r of ["company_secretary", "legal", "hr", "billing_admin", "viewer"] as const) expect(role(r)).toBeNull();
    for (const r of ["client_user", "investor", "employee", "auditor"] as const) expect(role(null, r)).toBeNull();
    expect(role(null)).toBeNull();
  });
  it("gives a professional a pass only for a company assigned to them", () => {
    expect(role("professional")).toBeNull();
    expect(role("professional", null, { assigned: true })).toBe("accountant");
  });
  it("gives none when a member rule hides finance, even if another role would allow it", () => {
    expect(role("finance", null, { revoked: ["finance:read"] })).toBeNull();
    expect(role("admin", null, { revoked: ["finance:read"] })).toBeNull();
    expect(role("professional", null, { assigned: true, revoked: ["ops:read"] })).toBeNull();
    expect(role("admin", "founder", { revoked: ["finance:read"] })).toBeNull();
  });
  it("ignores member rules for the owner", () => {
    expect(role("owner", null, { revoked: ["finance:read"] })).toBe("owner");
  });
});
