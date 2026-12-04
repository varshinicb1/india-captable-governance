import { NextResponse } from "next/server";
import { getEntitlementsReadOnly, type Entitlements } from "@/lib/billing/entitlements";
import { cheapestPlanWith, getPlan, hasFeature } from "@/lib/billing/catalog";
import { logger } from "@/lib/logger";
import { recordAudit, type AuditActor, type AuditCategory, type AuditGuest } from "@/lib/audit/trail";
import { storageQuotaBytes } from "./rules";
import { PortalError, type PortalClient } from "./store";

export const NO_STORE = { "Cache-Control": "no-store, private" } as const;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function portalErrorResponse(err: unknown, context: string) {
  if (err instanceof PortalError) return json({ error: err.message }, err.status);
  logger.error(`${context} failed`, { error: err instanceof Error ? err.message : String(err) });
  return json({ error: "Something went wrong on our side. Please try again." }, 500);
}

export interface PortalPlan {
  plan: string;
  planName: string;
  /** The plan includes the client portal and document storage (adding clients, uploading). */
  enabled: boolean;
  readOnly: boolean;
  quotaBytes: number;
  upgradeTo: string;
  upgradeName: string;
}

export function portalPlanFrom(ent: Entitlements): PortalPlan {
  const enabled = !ent.readOnly && hasFeature(ent.plan, "clientPortal");
  const upgradeTo = cheapestPlanWith("clientPortal", "practice");
  return {
    plan: ent.plan,
    planName: getPlan(ent.plan).name,
    enabled,
    readOnly: ent.readOnly,
    quotaBytes: enabled ? storageQuotaBytes(ent.plan) || storageQuotaBytes("practice_pro") : 0,
    upgradeTo,
    upgradeName: getPlan(upgradeTo).name,
  };
}

export async function portalPlan(firmId: string): Promise<PortalPlan> {
  return portalPlanFrom(await getEntitlementsReadOnly(firmId));
}

/** 402 for firms whose plan doesn't include the client portal. Reading what's already there keeps working. */
export function planRequired(p: PortalPlan) {
  return json(
    {
      error: p.readOnly
        ? "This workspace is read-only because there's no active plan. Choose a plan on the billing page to add clients or documents."
        : `The client portal and document storage are part of ${p.upgradeName}. Upgrade on the billing page to use them.`,
      code: p.readOnly ? "plan_required" : "plan_feature",
      upgradeTo: p.upgradeTo,
    },
    402,
  );
}

const PORTAL_AUDIT_CATEGORY: Record<string, AuditCategory> = {
  client_created: "settings",
  client_updated: "settings",
  contact_added: "access",
  contact_removed: "access",
  file_uploaded: "share",
  client_upload: "share",
  file_deleted: "document",
  file_downloaded: "view",
};

/**
 * Portal events in the shared hash-chained audit trail (IP, country, VPN verdict added there).
 * Staff pass their access context; a client signed in to their portal is a guest.
 */
export async function auditPortal(
  client: PortalClient,
  who: AuditActor | AuditGuest,
  action: string,
  summary: string,
  metadata: Record<string, unknown> = {},
  req?: Request,
  file?: { name: string; sha256?: string | null },
) {
  try {
    await recordAudit(req ?? null, who, {
      action: `portal.${action}`,
      category: PORTAL_AUDIT_CATEGORY[action] ?? "document",
      resourceType: file ? "client_portal_file" : "client_portal",
      resourceId: typeof metadata.fileId === "string" ? metadata.fileId : client.id,
      summary,
      startupId: client.startupId,
      firmId: client.firmId,
      ...(file ? { document: { kind: "client_portal_file", title: file.name, ...(file.sha256 ? { sha256: file.sha256 } : {}) } } : {}),
      metadata: { clientId: client.id, ...metadata },
    });
  } catch (err) {
    logger.error("Portal audit entry failed", { error: err instanceof Error ? err.message : String(err) });
  }
}

/** The audit identity of a client signed in to their portal. */
export function portalGuest(client: PortalClient, label?: string): AuditGuest {
  return { guest: true, label: label ? `${label} (${client.name})` : client.name, via: "portal_otp" };
}

/** Reads one uploaded file from a multipart form, refusing oversized bodies before buffering them. */
export async function readUpload(req: Request, maxBytes: number): Promise<{ form: FormData; file: File } | { error: string; status: 400 | 413 }> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len && len > maxBytes + 64 * 1024) return { error: `The file is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`, status: 413 };
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return { error: "Send the file as a form upload.", status: 400 };
  }
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Choose a file to upload.", status: 400 };
  if (file.size > maxBytes) return { error: `The file is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`, status: 413 };
  return { form, file };
}
