import { NextResponse } from "next/server";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { listCompanies } from "@/lib/ops/store";
import {
  createOrgMember,
  deleteOrgMember,
  listOrgMembers,
  sanitizeMemberInput,
  updateOrgMember,
} from "@/lib/org/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const H = BILLING_NO_STORE_HEADERS;

/** Only act on a company that exists; never fall back to another tenant's data. */
async function resolveCompany(raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const id = raw.trim().slice(0, 64);
  const companies = await listCompanies();
  return companies.some((c) => c.id === id) ? id : null;
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: H });
}

export async function GET(req: Request) {
  try {
    const companyId = await resolveCompany(new URL(req.url).searchParams.get("company"));
    if (!companyId) return fail("Unknown company.", 404);
    return NextResponse.json({ members: await listOrgMembers(companyId) }, { headers: H });
  } catch {
    return fail("Couldn't load the org chart.", 500);
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return fail(guard.error ?? "Not allowed.", guard.status);
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const companyId = await resolveCompany(body.companyId);
    if (!companyId) return fail("Unknown company.", 404);
    const input = sanitizeMemberInput(body);
    if (typeof input === "string") return fail(input, 400);
    const member = await createOrgMember(companyId, input);
    if (typeof member === "string") return fail(member, 400);
    await appendAuditEntry({
      actor: "Workspace Operator",
      action: "ORG_MEMBER_ADDED",
      resourceType: "org_member",
      resourceId: member.id,
      summary: `Added ${member.fullName} (${member.designation || member.role}) to the org chart`,
      metadata: { companyId, role: member.role, isSignatory: member.isSignatory },
    }).catch(() => {});
    return NextResponse.json({ member }, { status: 201, headers: H });
  } catch {
    return fail("Couldn't save that person.", 500);
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return fail(guard.error ?? "Not allowed.", guard.status);
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const companyId = await resolveCompany(body.companyId);
    if (!companyId) return fail("Unknown company.", 404);
    const id = typeof body.id === "string" ? body.id.slice(0, 40) : "";
    if (!id) return fail("Missing id.", 400);
    const input = sanitizeMemberInput(body);
    if (typeof input === "string") return fail(input, 400);
    const member = await updateOrgMember(companyId, id, input);
    if (typeof member === "string") return fail(member, member === "Not found." ? 404 : 400);
    await appendAuditEntry({
      actor: "Workspace Operator",
      action: "ORG_MEMBER_UPDATED",
      resourceType: "org_member",
      resourceId: id,
      summary: `Updated ${member.fullName} in the org chart`,
      metadata: { companyId, role: member.role, isSignatory: member.isSignatory, signingScopes: member.signingScopes },
    }).catch(() => {});
    return NextResponse.json({ member }, { headers: H });
  } catch {
    return fail("Couldn't save that change.", 500);
  }
}

export async function DELETE(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return fail(guard.error ?? "Not allowed.", guard.status);
  try {
    const url = new URL(req.url);
    const companyId = await resolveCompany(url.searchParams.get("company"));
    if (!companyId) return fail("Unknown company.", 404);
    const id = (url.searchParams.get("id") ?? "").slice(0, 40);
    const ok = await deleteOrgMember(companyId, id);
    if (!ok) return fail("Not found.", 404);
    await appendAuditEntry({
      actor: "Workspace Operator",
      action: "ORG_MEMBER_REMOVED",
      resourceType: "org_member",
      resourceId: id,
      summary: `Removed a person from the org chart`,
      metadata: { companyId },
    }).catch(() => {});
    return NextResponse.json({ ok: true }, { headers: H });
  } catch {
    return fail("Couldn't remove that person.", 500);
  }
}
