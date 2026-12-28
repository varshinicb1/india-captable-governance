import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePermission, type AccessContext } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { appBaseUrl, isEmailConfigured, sendEmail } from "@/lib/email/mailer";
import { clientIpFromRequest } from "@/lib/security/auth";
import { listDirectorsForCompanies } from "@/lib/registers/g2-store";
import { getInstruments, toDomain } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { parseEnvelopeInput } from "@/lib/esign/input";
import { agreementCompanyId, AGREEMENT_LABEL, isAgreementType, type AgreementType } from "@/lib/esign/agreements";
import {
  createEnvelope,
  getEnvelope,
  listEnvelopeEvents,
  listEnvelopes,
  listVersions,
  reissueLinks,
  sendEnvelope,
  updateDraft,
  verifyEnvelopeEvents,
  voidEnvelope,
} from "@/lib/esign/store";
import { availableMethods, fetchDocumentPdf, leegalityConfig, LeegalityError, listStampOptions, parseStampChoice } from "@/lib/esign/providers/leegality";
import { isLeegalityMethod, isSigningMethod, METHOD_LABEL, type LeegalityMethod, type SigningMethod } from "@/lib/esign/providers/methods";
import type { StampChoice } from "@/lib/esign/providers/leegality";
import { quoteSigning, rupees, SIGNING_PRICES, type SigningQuote } from "@/lib/esign/wallet/prices";
import { getBalance, refundUnsigned } from "@/lib/esign/wallet/wallet";
import {
  activateSignerViaLeegality,
  activeAgreementProvider,
  decodePdf,
  getProviderLink,
  listProviderLinks,
  publicInvites,
  remindViaLeegality,
  reopenViaLeegality,
  sendViaLeegality,
  syncFromLeegality,
  usageSummary,
  withdrawOnLeegality,
  type ProviderLink,
} from "@/lib/esign/providers/sync";

/**
 * Agreements for shareholders, directors and firms to sign on this company (shareholders'
 * agreements, deal memos). Built on the e-sign engine; every envelope is filed under
 * `startup:<company id>`, so one company can never read or change another's agreements.
 *  GET            list, plus suggested signers (shareholders and directors with an email on record)
 *  GET ?id=       one agreement with its signing events and versions
 *  POST           create a draft (send: true sends it at once)
 *  GET ?id=&download=signed|audit   the signed PDF or Leegality's audit trail (Leegality agreements)
 *  GET ?stamps=1  the e-stamp groups (states) and series in the Leegality account
 *  PATCH ?id=     action: edit | send | remind | activate | reopen | void | sync
 *
 * Each agreement is sent with a signing method: "simple" (the built-in e-signature: free, link + email code)
 * or, when Leegality is configured (LEEGALITY_* secrets), "aadhaar", "dsc" or "aadhaar_estamp". Leegality
 * methods need a PDF (built in the browser from the text, or the final PDF the company attaches).
 */

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

type Params = { params: Promise<{ slug: string }> };

function providerView(p: ProviderLink) {
  return {
    name: p.provider,
    documentId: p.externalId,
    pdfSha256: p.pdfSha256,
    status: p.status,
    syncedAt: p.syncedAt,
    sandbox: !p.production,
    method: p.method,
    methodLabel: METHOD_LABEL[p.method],
    signingOrder: p.signingOrder,
    stamp: p.stamp && { state: p.stamp.state ?? null, value: p.stamp.kind === "group" ? p.stamp.value : null, papers: p.stamp.papers ?? [] },
    invites: publicInvites(p),
    filed: Boolean(p.signedFileId),
  };
}

function methodsOffered(): SigningMethod[] {
  return ["simple", ...availableMethods(leegalityConfig())];
}

function strip<T extends { body: string; signers: Array<{ signatureImage: string | null }> }>(e: T) {
  return { ...e, body: e.body.slice(0, 280), signers: e.signers.map((s) => ({ ...s, signatureImage: null })) };
}

async function suggestions(ctx: AccessContext) {
  const startup = ctx.startup!;
  const db = await getDb();
  const [people, directors, instruments] = await Promise.all([
    db
      .select({ name: schema.stakeholders.name, email: schema.stakeholders.email, holderType: schema.stakeholders.holderType })
      .from(schema.stakeholders)
      .where(eq(schema.stakeholders.startupId, startup.id)),
    listDirectorsForCompanies([startup.id]),
    getInstruments(startup.id),
  ]);
  const cap = buildCapTable(instruments.map(toDomain));
  const shares = new Map(cap.holdings.map((h) => [h.holder.trim().toLowerCase(), h.issuedShares]));
  return {
    shareholders: people
      .filter((p) => (shares.get(p.name.trim().toLowerCase()) ?? 0) > 0)
      .map((p) => ({ name: p.name, email: p.email ?? "", role: p.holderType === "founder" ? "Shareholder (promoter)" : "Shareholder", shares: shares.get(p.name.trim().toLowerCase()) ?? 0 })),
    directors: directors.filter((d) => d.active).map((d) => ({ name: d.name, email: d.email ?? "", role: "Director", din: d.din })),
  };
}

async function deliver(req: Request, companyName: string, title: string, links: Array<{ name: string; email: string; token: string }>, dueAt: string | null, reminder: boolean) {
  const base = appBaseUrl(req);
  const emailOn = isEmailConfigured();
  const out: Array<{ name: string; email: string; url: string | null; emailed: boolean }> = [];
  for (const l of links) {
    const url = `${base}/sign/${l.token}`;
    let emailed = false;
    if (emailOn) {
      const r = await sendEmail({
        kind: "esign_request",
        to: l.email,
        mood: reminder ? "point" : undefined,
        subject: `${reminder ? "Reminder: " : ""}${companyName} asks you to sign: ${title}`,
        text: `Hello ${l.name},\n\n${companyName} has sent you "${title}" to sign.${dueAt ? `\n\nPlease respond by ${new Date(dueAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}.` : ""}\n\nThe link is private to you. We'll email you a one-time code when you sign.`,
        action: { label: "Review and sign", url },
      });
      emailed = r.delivered;
    }
    out.push({ name: l.name, email: l.email, url: emailed ? null : url, emailed });
  }
  return out;
}

export async function GET(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "documents:read", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const companyId = agreementCompanyId(g.ctx.startup!.id);
    const id = new URL(req.url).searchParams.get("id");
    if (id) {
      const envelope = await getEnvelope(id, companyId);
      if (!envelope) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
      const download = new URL(req.url).searchParams.get("download");
      if (download === "signed" || download === "audit") return downloadFromProvider(req, g.ctx, envelope.id, envelope.title, companyId, download);
      const [events, versions, provider] = await Promise.all([listEnvelopeEvents(id, companyId), listVersions(companyId, "envelope", id), getProviderLink(id, companyId)]);
      await recordAudit(req, g.ctx, {
        action: "agreement.viewed",
        category: "view",
        resourceType: "esign_envelope",
        resourceId: id,
        summary: `Opened the signing record of "${envelope.title}"`,
      });
      return NextResponse.json(
        { envelope, events, versions, chain: verifyEnvelopeEvents(events), emailCodes: isEmailConfigured(), provider: provider && providerView(provider) },
        { headers: NO_STORE },
      );
    }
    if (new URL(req.url).searchParams.get("stamps") === "1") {
      if (!g.ctx.permissions.has("documents:write")) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
      const cfg = leegalityConfig();
      if (!cfg?.workflows.aadhaar_estamp) return NextResponse.json({ error: "E-stamping is not set up." }, { status: 409, headers: NO_STORE });
      try {
        return NextResponse.json(await listStampOptions(cfg), { headers: NO_STORE });
      } catch (e) {
        return NextResponse.json({ error: e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality." }, { status: 502, headers: NO_STORE });
      }
    }
    const [envelopes, people, links] = await Promise.all([listEnvelopes(companyId), suggestions(g.ctx), listProviderLinks(companyId)]);
    const provider = activeAgreementProvider();
    return NextResponse.json(
      {
        envelopes: envelopes.map((e) => {
          const l = links.get(e.id);
          return { ...strip(e), provider: l?.provider ?? null, method: l?.method ?? null, filed: Boolean(l?.signedFileId) };
        }),
        provider,
        providerSandbox: provider === "leegality" ? !leegalityConfig()!.production : null,
        methods: methodsOffered(),
        usage: provider === "leegality" ? await usageSummary(companyId) : null,
        wallet: provider === "leegality" ? { balancePaise: await getBalance(companyId), prices: SIGNING_PRICES } : null,
        suggestions: people,
        canWrite: g.ctx.permissions.has("documents:write"),
        emailCodes: isEmailConfigured(),
        company: { name: g.ctx.startup!.name, cin: g.ctx.startup!.cin, city: g.ctx.startup!.city, state: g.ctx.startup!.state },
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return serverError(err, "Load agreements");
  }
}

export async function POST(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "documents:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const parsed = parseEnvelopeInput({ ...body, rule: "all_sign" });
    if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400, headers: NO_STORE });
    const type: AgreementType = isAgreementType(body.type) ? body.type : "other";
    const startup = g.ctx.startup!;
    const companyId = agreementCompanyId(startup.id);
    const id = await createEnvelope({
      companyId,
      kind: "document",
      rule: "all_sign",
      title: parsed.title,
      body: parsed.body,
      signers: parsed.signers,
      createdBy: g.ctx.actor,
      dueAt: parsed.dueAt,
    });
    await recordAudit(req, g.ctx, {
      action: "agreement.drafted",
      category: "signature",
      resourceType: "esign_envelope",
      resourceId: id,
      summary: `Drafted ${AGREEMENT_LABEL[type].toLowerCase()} "${parsed.title}" for ${parsed.signers.length} signer(s)`,
      document: { kind: type, title: parsed.title, content: `${parsed.title}\n${parsed.body}` },
      metadata: { type },
    });
    if (body.send === true) {
      const res = await send(req, g.ctx, id, body, type);
      if ("status" in res) return NextResponse.json({ id, error: res.error }, { status: 201, headers: NO_STORE });
      return NextResponse.json({ id, ...res }, { status: 201, headers: NO_STORE });
    }
    return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Create agreement");
  }
}

async function send(
  req: Request,
  ctx: AccessContext,
  id: string,
  body: Record<string, unknown>,
  typeIn?: AgreementType,
): Promise<{ error: string; status: number } | { ok: true; provider: string; delivery: Array<{ name: string; email: string; url: string | null; emailed: boolean }> }> {
  const startup = ctx.startup!;
  const companyId = agreementCompanyId(startup.id);
  const env = await getEnvelope(id, companyId);
  if (!env) return { error: "Not found.", status: 404 };
  // Leegality costs money per signer, so it is only used when the sender picks it.
  const method: SigningMethod = isSigningMethod(body.method) ? body.method : "simple";
  if (isLeegalityMethod(method)) {
    if (!methodsOffered().includes(method)) return { error: `${METHOD_LABEL[method]} is not set up yet. Choose another signing method.`, status: 409 };
    const pdf = decodePdf(body.pdf);
    if (typeof pdf === "string") return { error: pdf, status: 400 };
    const stamp = parseStampChoice(body.stamp);
    if (typeof stamp === "string") return { error: stamp, status: 400 };
    const type: AgreementType = typeIn ?? (isAgreementType(body.type) ? body.type : "other");
    const priced = await priceFor(method, env.signers.length, method === "aadhaar_estamp" ? stamp : null);
    if (typeof priced === "string") return { error: priced, status: 400 };
    const sent = await sendViaLeegality(env, ctx.actor, pdf, { ip: clientIpFromRequest(req), userAgent: req.headers.get("user-agent") ?? "" }, {
      method,
      docType: type,
      stamp: method === "aadhaar_estamp" ? stamp : null,
      cc: body.copyMe === false ? [] : [{ name: ctx.name || ctx.email, email: ctx.email }],
      redirectUrl: `${appBaseUrl(req)}/sign/complete`,
      charge: { orgId: startup.firmId, quote: priced },
    });
    if (typeof sent === "string") {
      const status = sent.includes("signing balance") && !sent.startsWith("Leegality") ? 402 : sent.startsWith("Only a draft") || sent.includes("this month") || sent.includes("not set up") || sent.startsWith("Choose") ? 409 : 502;
      return { error: sent, status };
    }
    await recordAudit(req, ctx, {
      action: "agreement.sent",
      category: "signature",
      resourceType: "esign_envelope",
      resourceId: id,
      summary: `Sent "${env.title}" to ${env.signers.length} signer(s) for ${METHOD_LABEL[method]} on Leegality`,
      document: { kind: type, title: env.title, format: "pdf", sha256: sent.pdfSha256 },
      metadata: { provider: "leegality", method, chargedPaise: priced.totalPaise },
    });
    // Leegality emails each signer its own invitation; the links are returned so the sender can also share them.
    return { ok: true, provider: "leegality", delivery: sent.links.map((l) => ({ ...l, emailed: false })) };
  }
  const links = await sendEnvelope(id, companyId, ctx.actor, { ip: clientIpFromRequest(req), userAgent: req.headers.get("user-agent") ?? "" });
  if (!links) return { error: "Only a draft with at least one signer can be sent.", status: 409 };
  const fresh = await getEnvelope(id, companyId);
  const delivery = await deliver(req, startup.name, env.title, links, fresh?.dueAt ?? null, false);
  await recordAudit(req, ctx, {
    action: "agreement.sent",
    category: "signature",
    resourceType: "esign_envelope",
    resourceId: id,
    summary: `Sent "${env.title}" to ${links.length} signer(s) for e-signature`,
    document: { kind: "agreement", title: env.title, sha256: env.bodyHash },
  });
  return { ok: true, provider: "builtin", delivery };
}

/** The price of a Leegality send, from our price list and (for e-stamp) the duty on the paper chosen. */
async function priceFor(method: LeegalityMethod, signers: number, stamp: StampChoice | null): Promise<SigningQuote | string> {
  if (method !== "aadhaar_estamp" || !stamp) return quoteSigning(method, signers, null);
  if (stamp.kind === "group") return quoteSigning(method, signers, { dutyPaise: stamp.value * 100, papers: 1 });
  const cfg = leegalityConfig();
  if (!cfg) return "Leegality is not set up.";
  try {
    const opts = await listStampOptions(cfg);
    const series = opts.series.find((x) => x.number === stamp.series);
    if (!series || series.denomination <= 0) return "That stamp series is not available. Choose the stamp paper again.";
    return quoteSigning(method, signers, { dutyPaise: Math.round(series.denomination * 100), papers: stamp.quantity });
  } catch {
    return "Could not read the stamp paper's value from Leegality. Try again in a minute.";
  }
}

async function downloadFromProvider(req: Request, ctx: AccessContext, id: string, title: string, companyId: string, which: "signed" | "audit") {
  const link = await getProviderLink(id, companyId);
  const cfg = leegalityConfig();
  if (!link || !cfg) return NextResponse.json({ error: "This agreement was not signed through Leegality." }, { status: 404, headers: NO_STORE });
  try {
    const bytes = await fetchDocumentPdf(cfg, link.externalId, which === "signed" ? "DOCUMENT" : "AUDIT_TRAIL");
    const name = `${title.replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 80) || "agreement"}${which === "audit" ? " - audit trail" : " - signed"}.pdf`;
    await recordAudit(req, ctx, {
      action: "document.downloaded",
      category: "export",
      resourceType: "esign_envelope",
      resourceId: id,
      summary: `Downloaded the ${which === "signed" ? "signed PDF" : "Leegality audit trail"} of "${title}"`,
      document: { kind: which === "signed" ? "signed_agreement" : "esign_audit_trail", title, format: "pdf", content: bytes },
    });
    return new Response(new Blob([bytes as BlobPart]), { headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"` } });
  } catch (e) {
    const msg = e instanceof LeegalityError ? (e.code === "document.not.completed" ? "The audit trail is ready once everyone has signed." : `Leegality: ${e.message}`) : "Could not reach Leegality.";
    return NextResponse.json({ error: msg }, { status: 502, headers: NO_STORE });
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "documents:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const companyId = agreementCompanyId(g.ctx.startup!.id);
    const env = await getEnvelope(id, companyId);
    if (!env) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    if (body.action === "edit") {
      const parsed = parseEnvelopeInput({ ...body, rule: "all_sign" });
      if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400, headers: NO_STORE });
      const ok = await updateDraft(id, companyId, parsed, g.ctx.actor);
      if (!ok) return NextResponse.json({ error: "Only drafts can be edited." }, { status: 409, headers: NO_STORE });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (body.action === "send") {
      const r = await send(req, g.ctx, id, body);
      if ("status" in r) return NextResponse.json({ error: r.error }, { status: r.status, headers: NO_STORE });
      return NextResponse.json(r, { headers: NO_STORE });
    }
    if (body.action === "remind") {
      if (env.status !== "sent") return NextResponse.json({ error: "Only an agreement out for signature can be chased." }, { status: 409, headers: NO_STORE });
      const link = await getProviderLink(id, companyId);
      if (link) {
        const r = await remindViaLeegality(link, typeof body.email === "string" ? body.email : undefined);
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status, headers: NO_STORE });
        await recordAudit(req, g.ctx, { action: "agreement.reminded", category: "signature", resourceType: "esign_envelope", resourceId: id, summary: `Had Leegality remind signers of "${env.title}"` });
        return NextResponse.json({ ok: true, message: r.message }, { headers: NO_STORE });
      }
      const links = await reissueLinks(id, companyId, g.ctx.actor, typeof body.signerId === "string" ? body.signerId : undefined);
      const delivery = await deliver(req, g.ctx.startup!.name, env.title, links, env.dueAt, true);
      return NextResponse.json({ ok: true, delivery }, { headers: NO_STORE });
    }
    if (body.action === "activate" || body.action === "reopen") {
      if (env.status !== "sent") return NextResponse.json({ error: "Only an agreement out for signature can be changed." }, { status: 409, headers: NO_STORE });
      const link = await getProviderLink(id, companyId);
      if (!link) return NextResponse.json({ error: "This agreement was not sent through Leegality." }, { status: 409, headers: NO_STORE });
      const r =
        body.action === "activate"
          ? await activateSignerViaLeegality(link, typeof body.email === "string" ? body.email : "")
          : await reopenViaLeegality(link, Math.min(60, Math.max(1, Number(body.days) || 7)));
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status, headers: NO_STORE });
      await recordAudit(req, g.ctx, {
        action: body.action === "activate" ? "agreement.signer_activated" : "agreement.reopened",
        category: "signature",
        resourceType: "esign_envelope",
        resourceId: id,
        summary: body.action === "activate" ? `Let ${String(body.email)} sign "${env.title}" out of order` : `Re-opened expired invitations on "${env.title}"`,
      });
      await syncFromLeegality(link);
      return NextResponse.json({ ok: true, message: r.message }, { headers: NO_STORE });
    }
    if (body.action === "sync") {
      const link = await getProviderLink(id, companyId);
      if (!link) return NextResponse.json({ error: "This agreement was not sent through Leegality." }, { status: 409, headers: NO_STORE });
      const r = await syncFromLeegality(link);
      if (typeof r === "string") return NextResponse.json({ error: r }, { status: 502, headers: NO_STORE });
      for (const c of r.changes) {
        await recordAudit(null, { guest: true, label: c.name, email: c.email, via: "leegality" }, {
          action: c.decision === "sign" ? "esign.signed" : "esign.declined",
          category: "signature",
          resourceType: "esign_envelope",
          resourceId: id,
          summary: `${c.name} ${c.decision === "sign" ? "signed" : "declined to sign"} "${env.title}" on Leegality (${c.verification.replace(/_/g, " ")})`,
          startupId: g.ctx.startup!.id,
          document: { kind: env.kind, title: env.title, sha256: link.pdfSha256 },
          metadata: { provider: "leegality", providerDocumentId: link.externalId },
        });
      }
      return NextResponse.json({ ok: true, changes: r.changes.length, status: r.status, filed: r.archived }, { headers: NO_STORE });
    }
    if (body.action === "void") {
      let link = env.status === "sent" ? await getProviderLink(id, companyId) : null;
      if (link) {
        // Read the latest signatures first, so only people who really have not signed are refunded.
        await syncFromLeegality(link).catch(() => null);
        link = (await getProviderLink(id, companyId)) ?? link;
        await withdrawOnLeegality(link);
      }
      const ok = await voidEnvelope(id, companyId, g.ctx.actor, typeof body.reason === "string" ? body.reason.slice(0, 300) : "");
      if (!ok) return NextResponse.json({ error: "This agreement is already closed." }, { status: 409, headers: NO_STORE });
      const refunded = link ? await refundUnsigned(companyId, id, link.invites.filter((i) => !i.signed).length, g.ctx.actor) : 0;
      await recordAudit(req, g.ctx, {
        action: "agreement.voided",
        category: "signature",
        resourceType: "esign_envelope",
        resourceId: id,
        summary: `Withdrew "${env.title}"${refunded ? `; ${rupees(refunded)} returned to the signing balance` : ""}`,
      });
      return NextResponse.json({ ok: true, refundedPaise: refunded }, { headers: NO_STORE });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Update agreement");
  }
}
