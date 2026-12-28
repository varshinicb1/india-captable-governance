import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { requireOpsAccess } from "@/lib/access/ops-guard";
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

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: H });
}

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"));
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    return NextResponse.json({ members: await listOrgMembers(companyId) }, { headers: H });
  } catch {
    return fail("Couldn't load the org chart.", 500);
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return fail(guard.error ?? "Not allowed.", guard.status);
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "org member", read.body, async () => {
      const companyId = g.ctx.companyId;
      const input = sanitizeMemberInput(body);
      if ("refused" in input) return NextResponse.json({ error: Object.values(input.refused)[0]![0], details: input.refused }, { status: 400, headers: H });
      const member = await createOrgMember(companyId, input);
      if (typeof member === "string") return fail(member, 400);
      await appendAuditEntry({
        actor: g.ctx.actor,
        action: "ORG_MEMBER_ADDED",
        resourceType: "org_member",
        resourceId: member.id,
        summary: `Added ${member.fullName} (${member.designation || member.role}) to the org chart`,
        metadata: { companyId, role: member.role, isSignatory: member.isSignatory },
      }).catch(() => {});
      return NextResponse.json({ member }, { status: 201, headers: H });
    });
  } catch {
    return fail("Couldn't save that person.", 500);
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return fail(guard.error ?? "Not allowed.", guard.status);
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const id = typeof body.id === "string" ? body.id.slice(0, 40) : "";
    if (!id) return fail("Missing id.", 400);
    const input = sanitizeMemberInput(body);
    if ("refused" in input) return NextResponse.json({ error: Object.values(input.refused)[0]![0], details: input.refused }, { status: 400, headers: H });
    const member = await updateOrgMember(companyId, id, input);
    if (typeof member === "string") return fail(member, member === "Not found." ? 404 : 400);
    await appendAuditEntry({
      actor: g.ctx.actor,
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
    const g = await requireOpsAccess(req, "write", url.searchParams.get("company"), "secretarial");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const id = (url.searchParams.get("id") ?? "").slice(0, 40);
    const ok = await deleteOrgMember(companyId, id);
    if (!ok) return fail("Not found.", 404);
    await appendAuditEntry({
      actor: g.ctx.actor,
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
