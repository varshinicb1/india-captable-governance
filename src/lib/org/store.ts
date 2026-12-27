import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureOpsTables, DEFAULT_COMPANY_ID } from "@/lib/ops/store";
import {
  ORG_ROLE_LABELS,
  SIGNING_SCOPE_LABELS,
  createsCycle,
  type OrgMember,
  type OrgMemberInput,
  type OrgRole,
  type SigningScope,
} from "./types";

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

let ready: Promise<void> | null = null;

export function ensureOrgTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await ensureOpsTables();
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "org_members" (
          "id" text PRIMARY KEY,
          "company_id" text NOT NULL,
          "full_name" text NOT NULL,
          "designation" text NOT NULL DEFAULT '',
          "role" text NOT NULL DEFAULT 'employee',
          "department" text NOT NULL DEFAULT '',
          "email" text NOT NULL DEFAULT '',
          "phone" text NOT NULL DEFAULT '',
          "din" text NOT NULL DEFAULT '',
          "pan" text NOT NULL DEFAULT '',
          "address" text NOT NULL DEFAULT '',
          "reports_to" text,
          "is_signatory" boolean NOT NULL DEFAULT false,
          "signing_scopes" text NOT NULL DEFAULT '',
          "signing_limit" double precision NOT NULL DEFAULT 0,
          "sign_order" integer NOT NULL DEFAULT 100,
          "appointed_on" text NOT NULL DEFAULT '',
          "updated_at" text NOT NULL
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "org_members_company_idx" ON "org_members" ("company_id")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

const ROLES = Object.keys(ORG_ROLE_LABELS) as OrgRole[];
const SCOPES = Object.keys(SIGNING_SCOPE_LABELS) as SigningScope[];

function mapRow(r: Record<string, unknown>): OrgMember {
  return {
    id: String(r.id),
    companyId: String(r.company_id),
    fullName: String(r.full_name),
    designation: String(r.designation ?? ""),
    role: (ROLES.includes(r.role as OrgRole) ? r.role : "employee") as OrgRole,
    department: String(r.department ?? ""),
    email: String(r.email ?? ""),
    phone: String(r.phone ?? ""),
    din: String(r.din ?? ""),
    pan: String(r.pan ?? ""),
    address: String(r.address ?? ""),
    reportsTo: r.reports_to ? String(r.reports_to) : null,
    isSignatory: Boolean(r.is_signatory),
    signingScopes: String(r.signing_scopes ?? "")
      .split(",")
      .filter((s): s is SigningScope => SCOPES.includes(s as SigningScope)),
    signingLimit: Number(r.signing_limit ?? 0) || 0,
    signOrder: Number(r.sign_order ?? 100) || 100,
    appointedOn: String(r.appointed_on ?? ""),
    updatedAt: String(r.updated_at),
  };
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Validate and normalise untrusted input. Returns an error string or the clean record. */
/** The person to save, or what is wrong by field. */
export function sanitizeMemberInput(body: Record<string, unknown>): OrgMemberInput | { refused: Record<string, string[]> } {
  const refused: Record<string, string[]> = {};
  const fullName = clip(body.fullName, 120);
  if (fullName.length < 2) refused.fullName = ["Enter the person's full name."];
  const role = ROLES.includes(body.role as OrgRole) ? (body.role as OrgRole) : "employee";
  const din = clip(body.din, 8).replace(/\D/g, "");
  if (din && din.length !== 8) refused.din = ["A DIN has 8 digits."];
  const pan = clip(body.pan, 10).toUpperCase();
  if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) refused.pan = ["Check the PAN. It looks like ABCDE1234F."];
  const email = clip(body.email, 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) refused.email = ["Enter a full email address, like name@company.in."];
  if (Object.keys(refused).length > 0) return { refused };
  const scopesIn = Array.isArray(body.signingScopes) ? body.signingScopes : [];
  const signingScopes = scopesIn.filter((s): s is SigningScope => SCOPES.includes(s as SigningScope));
  const isSignatory = body.isSignatory === true;
  const limit = Number(body.signingLimit ?? 0);
  const order = Number(body.signOrder ?? 100);
  return {
    fullName,
    designation: clip(body.designation, 120),
    role,
    department: clip(body.department, 80),
    email,
    phone: clip(body.phone, 30),
    din,
    pan,
    address: clip(body.address, 300),
    reportsTo: typeof body.reportsTo === "string" && body.reportsTo ? body.reportsTo.slice(0, 40) : null,
    isSignatory,
    signingScopes: isSignatory ? (signingScopes.length ? signingScopes : ["all"]) : [],
    signingLimit: Number.isFinite(limit) && limit > 0 ? Math.round(limit) : 0,
    signOrder: Number.isFinite(order) ? Math.max(1, Math.min(999, Math.round(order))) : 100,
    appointedOn: clip(body.appointedOn, 10),
  };
}

export async function listOrgMembers(companyId?: string | null): Promise<OrgMember[]> {
  await ensureOrgTable();
  const db = await getDb();
  const cid = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "org_members" WHERE "company_id" = ${cid} ORDER BY "sign_order" ASC, "full_name" ASC`),
  );
  return rows.map(mapRow);
}

export async function createOrgMember(companyId: string, input: OrgMemberInput): Promise<OrgMember | string> {
  await ensureOrgTable();
  const db = await getDb();
  const existing = await listOrgMembers(companyId);
  if (existing.length >= 500) return "This company already has 500 people in its org chart.";
  if (input.reportsTo && !existing.some((m) => m.id === input.reportsTo)) return "Pick a manager from this company.";
  const id = `org_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  await db.execute(sql`
    INSERT INTO "org_members" ("id","company_id","full_name","designation","role","department","email","phone","din","pan",
      "address","reports_to","is_signatory","signing_scopes","signing_limit","sign_order","appointed_on","updated_at")
    VALUES (${id}, ${companyId}, ${input.fullName}, ${input.designation}, ${input.role}, ${input.department}, ${input.email},
      ${input.phone}, ${input.din}, ${input.pan}, ${input.address}, ${input.reportsTo}, ${input.isSignatory},
      ${input.signingScopes.join(",")}, ${input.signingLimit}, ${input.signOrder}, ${input.appointedOn}, ${now})
  `);
  return { id, companyId, updatedAt: now, ...input };
}

export async function updateOrgMember(companyId: string, id: string, input: OrgMemberInput): Promise<OrgMember | string> {
  await ensureOrgTable();
  const db = await getDb();
  const members = await listOrgMembers(companyId);
  if (!members.some((m) => m.id === id)) return "Not found.";
  if (input.reportsTo && !members.some((m) => m.id === input.reportsTo)) return "Pick a manager from this company.";
  if (createsCycle(members, id, input.reportsTo)) return "That would make a reporting loop.";
  const now = new Date().toISOString();
  await db.execute(sql`
    UPDATE "org_members" SET "full_name" = ${input.fullName}, "designation" = ${input.designation}, "role" = ${input.role},
      "department" = ${input.department}, "email" = ${input.email}, "phone" = ${input.phone}, "din" = ${input.din},
      "pan" = ${input.pan}, "address" = ${input.address}, "reports_to" = ${input.reportsTo},
      "is_signatory" = ${input.isSignatory}, "signing_scopes" = ${input.signingScopes.join(",")},
      "signing_limit" = ${input.signingLimit}, "sign_order" = ${input.signOrder}, "appointed_on" = ${input.appointedOn},
      "updated_at" = ${now}
    WHERE "id" = ${id} AND "company_id" = ${companyId}
  `);
  return { id, companyId, updatedAt: now, ...input };
}

export async function deleteOrgMember(companyId: string, id: string): Promise<boolean> {
  await ensureOrgTable();
  const db = await getDb();
  const members = await listOrgMembers(companyId);
  const target = members.find((m) => m.id === id);
  if (!target) return false;
  // Re-point direct reports to the removed person's manager so nobody is orphaned.
  await db.execute(sql`
    UPDATE "org_members" SET "reports_to" = ${target.reportsTo}
    WHERE "company_id" = ${companyId} AND "reports_to" = ${id}
  `);
  await db.execute(sql`DELETE FROM "org_members" WHERE "id" = ${id} AND "company_id" = ${companyId}`);
  return true;
}
