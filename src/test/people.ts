import { getDb, schema } from "@/db";
import type { CompanyRole, OrgRole } from "@/lib/access/rbac";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { requester } from "./session";

/** Quick test world: organisations, companies and signed-in people with a given role. Made-up data only. */

let n = 0;

export async function makeFirm(name: string, kind: "company" | "practice" = "company") {
  const db = await getDb();
  const [f] = await db.insert(schema.firms).values({ name, city: "Hyderabad", kind }).returning();
  return f!;
}

export async function makeStartup(firmId: string, name: string, cin = "CIN pending") {
  const db = await getDb();
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${++n}-${Date.now().toString(36)}`;
  const [s] = await db
    .insert(schema.startups)
    .values({
      firmId, slug, name, cin, sector: "Software", city: "Hyderabad", state: "Telangana", stage: "Seed", incorporationYear: 2025,
      authorisedShares: 10000, founderName: "Kavya Rao", summary: "Test", nextAction: "None",
    })
    .returning();
  return s!;
}

export async function makePerson(p: { name: string; org?: { firmId: string; role: OrgRole }; company?: { startupId: string; role: CompanyRole }; mfa?: boolean }) {
  const db = await getDb();
  const [user] = await db
    .insert(schema.workspaceUsers)
    .values({
      email: `person-${++n}-${Date.now()}@example.test`, name: p.name, passwordHash: "x", emailVerifiedAt: new Date(),
      mfaEnabled: p.mfa ?? false, activeFirmId: p.org?.firmId ?? null, role: "founder",
    })
    .returning();
  if (p.org) await db.insert(schema.orgMemberships).values({ firmId: p.org.firmId, userId: user!.id, role: p.org.role });
  if (p.company) await db.insert(schema.companyMemberships).values({ startupId: p.company.startupId, userId: user!.id, role: p.company.role });
  const { token } = await createUserSession({ user: user!, mfaVerified: true, authMethod: "password" });
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
  return { ...user!, cookie, req: requester(cookie) };
}
export type Person = Awaited<ReturnType<typeof makePerson>>;
