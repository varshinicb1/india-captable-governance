import { recordAudit, type AuditActor, type AuditCategory } from "@/lib/audit/trail";

const CATEGORY: Record<string, AuditCategory> = {
  "cacs.certificate_generated": "document",
  "cacs.document_shared": "share",
  "cacs.sent_for_signature": "signature",
  "cacs.invite_accepted": "access",
  "cacs.hire_assigned": "access",
};

/**
 * Audit entry for CA/CS work (generated certificates, assignments, signing requests). Goes through the
 * platform audit trail, which records the person, acting firm, client company, IP and VPN check. Never throws.
 */
export async function auditCacs(
  req: Request,
  who: AuditActor,
  input: {
    actor: string;
    orgId: string | null;
    userId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    summary: string;
    startupId?: string | null;
    metadata?: Record<string, unknown>;
    document?: { kind: string; title: string; asOf?: string };
  },
): Promise<void> {
  const actingFirm = who.firmId ?? null;
  await recordAudit(req, who, {
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    summary: input.summary,
    category: CATEGORY[input.action] ?? "access",
    startupId: input.startupId ?? null,
    firmId: input.orgId,
    onBehalfOf: input.startupId && actingFirm ? { kind: "company", id: input.startupId } : null,
    document: input.document,
    metadata: input.metadata,
  });
}
