import { saveOnce } from "@/lib/save-once";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { canUseArea, docCategoryArea } from "@/lib/access/rbac";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createOpsDocument,
  deleteOpsDocument,
  getLetterhead,
  listOpsDocuments,
  updateOpsDocumentStatus,
  type OpsDocCategory,
  type OpsDocStatus,
} from "@/lib/ops/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const VALID_CATEGORIES: OpsDocCategory[] = ["hr", "cs", "legal"];
const VALID_STATUSES: OpsDocStatus[] = ["draft", "review", "signed"];

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"));
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const [all, letterhead] = await Promise.all([
      listOpsDocuments(companyId),
      getLetterhead(companyId),
    ]);
    // HR sees HR papers, Legal sees contracts, the Company Secretary sees board papers.
    const documents = all.filter((d) => canUseArea(g.ctx.permissions, docCategoryArea(d.category)));
    return NextResponse.json({ documents, letterhead }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load documents", { error: err instanceof Error ? err.message : String(err) }), "Failed to load documents") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const category = typeof body.category === "string" && VALID_CATEGORIES.includes(body.category as OpsDocCategory)
      ? (body.category as OpsDocCategory)
      : "hr";
    const docType = typeof body.docType === "string" ? body.docType.trim() : "custom";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const counterparty = typeof body.counterparty === "string" ? body.counterparty.trim() : "";
    const bodyText = typeof body.bodyText === "string" ? body.bodyText.trim() : "";

    if (title.length < 2 || bodyText.length < 10) {
      return NextResponse.json(
        { error: "Document title and body content are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const g = await requireOpsAccess(
      req,
      "write",
      typeof body.companyId === "string" ? body.companyId : null,
      docCategoryArea(category),
    );
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "document", read.body, async () => {
      const companyId = g.ctx.companyId;
      const createdBy = g.ctx.name;
      const document = await createOpsDocument({
        companyId,
        category,
        docType,
        title,
        counterparty,
        bodyText,
        createdBy,
      });

      if (typeof body.status === "string" && VALID_STATUSES.includes(body.status as OpsDocStatus) && body.status !== "draft") {
        await updateOpsDocumentStatus(document.id, body.status as OpsDocStatus);
        document.status = body.status as OpsDocStatus;
      }

      await appendAuditEntry({
        actor: document.createdBy,
        action: "OPS_DOCUMENT_CREATED",
        resourceType: `ops_${document.category}`,
        resourceId: document.id,
        summary: `Archived ${document.title} (${document.category.toUpperCase()}) in Corporate Document Vault`,
        metadata: { docType: document.docType, counterparty: document.counterparty, status: document.status },
      }).catch(() => {});

      return NextResponse.json({ document }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
    });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to save document", { error: err instanceof Error ? err.message : String(err) }), "Failed to save document") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const status = typeof body.status === "string" ? (body.status as OpsDocStatus) : null;
    if (!id || !status || !VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: "Valid document id and status (draft | review | signed) are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }
    const g = await requireOpsRecordAccess(req, "write", "ops_documents", id);
    if (!g.ok) return g.response;
    await updateOpsDocumentStatus(id, status);

    const sealHash =
      status === "signed"
        ? crypto.createHash("sha256").update(`${id}|${new Date().toISOString().slice(0, 10)}|executed`).digest("hex").slice(0, 16).toUpperCase()
        : null;

    await appendAuditEntry({
      actor: g.ctx.actor,
      action: status === "signed" ? "DOCUMENT_EXECUTED_ESIGN" : "DOCUMENT_STATUS_UPDATED",
      resourceType: "ops_document",
      resourceId: id,
      summary:
        status === "signed"
          ? `Executed & SHA-256 sealed document ${id} (Seal: ${sealHash})`
          : `Updated document ${id} status to ${status}`,
      metadata: { id, status, ...(sealHash ? { sealHash } : {}) },
    }).catch(() => {});

    return NextResponse.json({ ok: true, id, status, sealHash }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to update document status", { error: err instanceof Error ? err.message : String(err) }), "Failed to update document status") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }

  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json(
        { error: "Missing document id query parameter." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }
    const g = await requireOpsRecordAccess(req, "write", "ops_documents", id);
    if (!g.ok) return g.response;
    await deleteOpsDocument(id);
    return NextResponse.json({ ok: true, id }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to delete document", { error: err instanceof Error ? err.message : String(err) }), "Failed to delete document") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
