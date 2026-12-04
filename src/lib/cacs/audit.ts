import { appendAuditEntry } from "@/lib/security/audit-chain";
import { clientIpFromRequest } from "@/lib/security/auth";

/**
 * Audit entry for CA/CS work (generated documents, assignments, signing requests): who did it, from which
 * organisation, and the network it came from (IP, country, network owner from Cloudflare). A separate
 * platform-wide audit helper with VPN detection is being built; when it lands, swap the body of this function
 * for it so every caller benefits. Never throws.
 */
export async function auditCacs(
  req: Request,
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
  },
): Promise<void> {
  const cf = (req as Request & { cf?: { asOrganization?: string; asn?: number; country?: string } }).cf;
  try {
    await appendAuditEntry({
      startupId: input.startupId ?? null,
      actor: input.actor,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      summary: input.summary,
      metadata: {
        ...input.metadata,
        orgId: input.orgId,
        userId: input.userId,
        ip: clientIpFromRequest(req),
        country: req.headers.get("cf-ipcountry") ?? cf?.country ?? null,
        network: cf?.asOrganization ?? null,
        asn: cf?.asn ?? null,
        userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200),
      },
    });
  } catch {
    // Auditing must never break the action itself.
  }
}
