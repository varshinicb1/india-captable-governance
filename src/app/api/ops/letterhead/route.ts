import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { assignOpsCompanyToFirm, listCompaniesForUser, requireOpsAccess } from "@/lib/access/ops-guard";
import { requirePermission } from "@/lib/access/guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  getLetterhead,
    saveLetterhead,
  type CompanyJurisdiction,
  type LetterheadStyle,
} from "@/lib/ops/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { sanitizeDesign, TEMPLATE_IDS } from "@/lib/letterhead/design";

export const dynamic = "force-dynamic";

const ALLOWED_STYLES: readonly LetterheadStyle[] = TEMPLATE_IDS;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"));
    if (!g.ok) return g.response;
    const [letterhead, companies] = await Promise.all([getLetterhead(g.ctx.companyId), listCompaniesForUser(g.ctx)]);
    return NextResponse.json({ letterhead, companies }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load letterhead", { error: err instanceof Error ? err.message : String(err) }), "Failed to load letterhead") },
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
    const g = await requireOpsAccess(
      req,
      "write",
      typeof body.id === "string" ? body.id : typeof body.companyId === "string" ? body.companyId : null,
      "secretarial",
    );
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const companyName = typeof body.companyName === "string" ? body.companyName.trim() : "";
    if (companyName.length < 2) {
      return NextResponse.json(
        { error: "Company legal name must be at least 2 characters." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    // The name ties this profile to its cap table, and with it who may open it, so a person whose access is
    // limited to this company can't change it.
    if (g.ctx.allowedStartupIds && companyName.toLowerCase() !== (await getLetterhead(companyId)).companyName.trim().toLowerCase()) {
      return NextResponse.json(
        { error: "Ask an owner or admin to change the company's legal name." },
        { status: 403, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    let logoDataUrl: string | null | undefined = undefined;
    if (body.logoDataUrl === null || body.logoDataUrl === "") {
      logoDataUrl = null;
    } else if (typeof body.logoDataUrl === "string") {
      if (!body.logoDataUrl.startsWith("data:image/")) {
        return NextResponse.json(
          { error: "Logo must be a valid image data URL (PNG, JPG, WebP, or SVG)." },
          { status: 400, headers: BILLING_NO_STORE_HEADERS },
        );
      }
      if (body.logoDataUrl.length > 400_000) {
        return NextResponse.json(
          { error: "Logo image exceeds 400 KB limit. Please upload a smaller or compressed logo." },
          { status: 400, headers: BILLING_NO_STORE_HEADERS },
        );
      }
      logoDataUrl = body.logoDataUrl;
    }

    const rawStyle = typeof body.templateStyle === "string" ? (body.templateStyle as LetterheadStyle) : "executive";
    const templateStyle: LetterheadStyle = ALLOWED_STYLES.includes(rawStyle) ? rawStyle : "executive";

    const rawColor = typeof body.accentColor === "string" ? body.accentColor.trim() : "#047857";
    const fallbackAccent = HEX_COLOR_RE.test(rawColor) ? rawColor : "#047857";

    const rawDesign = body.design && typeof body.design === "object" ? (body.design as Record<string, unknown>) : null;
    const rawSignature = rawDesign?.signatureDataUrl;
    if (typeof rawSignature === "string" && rawSignature) {
      if (!rawSignature.startsWith("data:image/")) {
        return NextResponse.json({ error: "Signature must be an image." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
      }
      if (rawSignature.length > 250_000) {
        return NextResponse.json(
          { error: "Signature image is over 180 KB. Please upload a smaller PNG." },
          { status: 400, headers: BILLING_NO_STORE_HEADERS },
        );
      }
    }
    const rawSignatories = Array.isArray(rawDesign?.signatories) ? (rawDesign!.signatories as Array<Record<string, unknown>>) : [];
    if (rawSignatories.some((sg) => typeof sg?.signatureDataUrl === "string" && (sg.signatureDataUrl as string).length > 250_000)) {
      return NextResponse.json(
        { error: "One of the signature images is too large. Please upload a smaller scan." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }
    const design = sanitizeDesign(rawDesign, fallbackAccent, templateStyle);
    // Older screens read accentColor; keep it in step with the designer's primary colour.
    const accentColor = design.palette.primary;

    const jurisdiction: CompanyJurisdiction = body.jurisdiction === "US" ? "US" : "IN";
    const rawOpacity = Number(body.watermarkOpacity ?? 0.06);
    const watermarkOpacity = Number.isFinite(rawOpacity) ? Math.max(0.03, Math.min(0.3, rawOpacity)) : 0.06;

    const letterhead = await saveLetterhead(
      {
        domain: typeof body.domain === "string" ? body.domain.trim().toLowerCase() : undefined,
        jurisdiction,
        currency: jurisdiction === "US" ? "USD" : "INR",
        companyName,
        tagline: typeof body.tagline === "string" ? body.tagline.trim() : "",
        cin: typeof body.cin === "string" ? body.cin.trim().toUpperCase() : "",
        gstin: typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "",
        registeredAddress: typeof body.registeredAddress === "string" ? body.registeredAddress.trim() : "",
        email: typeof body.email === "string" ? body.email.trim() : "",
        phone: typeof body.phone === "string" ? body.phone.trim() : "",
        website: typeof body.website === "string" ? body.website.trim() : "",
        ...(logoDataUrl !== undefined ? { logoDataUrl } : {}),
        accentColor,
        templateStyle,
        watermarkEnabled: typeof body.watermarkEnabled === "boolean" ? body.watermarkEnabled : true,
        watermarkText: typeof body.watermarkText === "string" ? body.watermarkText.trim() : "",
        watermarkOpacity,
        signatoryName: typeof body.signatoryName === "string" ? body.signatoryName.trim() : "",
        signatoryTitle: typeof body.signatoryTitle === "string" ? body.signatoryTitle.trim() : "Director",
        footerNote: typeof body.footerNote === "string" ? body.footerNote.trim() : "",
        design,
      },
      companyId,
    );

    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "LETTERHEAD_UPDATED",
      resourceType: "company_letterhead",
      resourceId: letterhead.id,
      summary: `Updated official letterhead & watermark for ${letterhead.companyName} (${letterhead.jurisdiction} · ${letterhead.templateStyle})`,
      metadata: {
        companyId: letterhead.id,
        companyName: letterhead.companyName,
        jurisdiction: letterhead.jurisdiction,
        watermarkEnabled: letterhead.watermarkEnabled,
        palette: letterhead.design.palette,
        font: letterhead.design.font,
      },
    }).catch(() => {});

    return NextResponse.json({ letterhead, saved: true }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to save letterhead", { error: err instanceof Error ? err.message : String(err) }), "Failed to save letterhead") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
