import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";
import { isEmailConfigured, sendEmail } from "@/lib/email/mailer";
import { clientIpFromRequest, getActiveSessionFromRequest } from "@/lib/security/auth";
import { consumeRateLimit } from "@/lib/security/throttle";
import { getLetterhead } from "@/lib/ops/store";
import { DECISION_LABEL, isFinal, LEGAL_NOTICE, RULE_DECISIONS, RULE_LABEL, validSignatureImage, type Decision, type Verification } from "@/lib/esign/core";
import { checkOtp, findByToken, issueOtp, markViewed, recordResponse, type SignerSession } from "@/lib/esign/store";
import { AGREEMENT_LEGAL_POINTS, AGREEMENT_PREFIX } from "@/lib/esign/agreements";
import { recordAudit } from "@/lib/audit/trail";

/** The company shown to the signer. Agreements are filed under `startup:<id>`; board papers under the ops company. */
async function signerCompany(companyId: string): Promise<{ name: string; cin: string; logo: string | null; startupId: string | null } | null> {
  if (companyId.startsWith(AGREEMENT_PREFIX)) {
    const startupId = companyId.slice(AGREEMENT_PREFIX.length);
    if (!/^[0-9a-f-]{36}$/i.test(startupId)) return null;
    const db = await getDb();
    const res = await db.execute(sql`SELECT "name", "cin" FROM "startups" WHERE "id" = ${startupId}::uuid LIMIT 1`);
    const row = ((res as { rows?: Array<Record<string, unknown>> }).rows ?? (res as unknown as Array<Record<string, unknown>>))[0];
    return row ? { name: String(row.name), cin: String(row.cin ?? ""), logo: null, startupId } : null;
  }
  const lh = await getLetterhead(companyId).catch(() => null);
  // getLetterhead falls back to another company when the id is unknown: only trust an exact match.
  return lh && lh.id === companyId ? { name: lh.companyName, cin: lh.cin, logo: lh.logoDataUrl, startupId: null } : null;
}

/** Signing-link activity on the main audit trail, with the signer's IP and VPN check, filed under the company. */
async function auditSigner(req: Request, s: SignerSession, action: string, summary: string) {
  const company = s.envelope.companyId.startsWith(AGREEMENT_PREFIX) ? s.envelope.companyId.slice(AGREEMENT_PREFIX.length) : null;
  await recordAudit(req, { guest: true, label: s.signer.name, email: s.signer.email, via: "esign_link" }, {
    action,
    category: "signature",
    resourceType: "esign_envelope",
    resourceId: s.envelope.id,
    summary,
    startupId: company,
    document: { kind: s.envelope.kind, title: s.envelope.title, sha256: s.envelope.bodyHash },
  });
}

/**
 * Public signing endpoint. The random token in the URL is the only key: it maps to exactly one signer row,
 * and nothing about other companies, envelopes or signers' contact details is returned.
 */

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function meta(req: Request) {
  return { ip: clientIpFromRequest(req), userAgent: req.headers.get("user-agent") ?? "" };
}

function notFound() {
  return NextResponse.json({ error: "This signing link is not valid or has expired. Ask the sender for a new link." }, { status: 404, headers: NO_STORE });
}

async function view(s: SignerSession) {
  const company = await signerCompany(s.envelope.companyId);
  const env = s.envelope;
  const answered = env.signers.filter((x) => x.decision).length;
  return {
    company: company ? { name: company.name, cin: company.cin, logo: company.logo } : null,
    envelope: {
      title: env.title,
      body: env.body,
      documentHash: env.bodyHash,
      version: env.version,
      kind: env.kind,
      rule: env.rule,
      ruleLabel: RULE_LABEL[env.rule],
      status: env.status,
      outcome: isFinal(env.status) ? env.outcomeReason : null,
      dueAt: env.dueAt,
      sentBy: env.createdBy.replace(/\s*\(.*\)$/, ""),
      progress: { answered, total: env.signers.length },
    },
    signer: {
      name: s.signer.name,
      email: s.signer.email,
      role: s.signer.role,
      weight: s.signer.weight,
      interested: s.signer.interested,
      decision: s.signer.decision,
      decisionLabel: s.signer.decision ? DECISION_LABEL[s.signer.decision] : null,
      respondedAt: s.signer.respondedAt,
      verification: s.signer.verification,
    },
    choices: RULE_DECISIONS[env.rule].map((d) => ({ value: d, label: DECISION_LABEL[d] })),
    emailCodes: isEmailConfigured(),
    legal: env.companyId.startsWith(AGREEMENT_PREFIX) ? { short: LEGAL_NOTICE.short, points: AGREEMENT_LEGAL_POINTS } : LEGAL_NOTICE,
  };
}

/** True when the visitor is signed in to a Stakethread account with this email that has been verified. */
async function accountMatches(req: Request, email: string): Promise<boolean> {
  const session = await getActiveSessionFromRequest(req).catch(() => null);
  if (!session || session.email.toLowerCase() !== email.toLowerCase()) return false;
  const db = await getDb();
  const res = await db.execute(sql`SELECT "email_verified_at", "auth_provider" FROM "workspace_users" WHERE "id" = ${session.userId}::uuid LIMIT 1`);
  const row = ((res as { rows?: Array<Record<string, unknown>> }).rows ?? [])[0];
  return Boolean(row && (row.email_verified_at || row.auth_provider === "google"));
}

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const rl = await consumeRateLimit(`esign-view:${clientIpFromRequest(req)}`, 120, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: NO_STORE });
    const s = await findByToken(token);
    if (!s) return notFound();
    if (s.envelope.status === "sent") {
      if (!s.signer.viewedAt) await auditSigner(req, s, "esign.viewed", `${s.signer.name} opened "${s.envelope.title}" to sign`);
      await markViewed(s, meta(req));
    }
    const body = await view(s);
    return NextResponse.json({ ...body, accountVerified: await accountMatches(req, s.signer.email) }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to open signing link", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not open this document." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const m = meta(req);
    const rl = await consumeRateLimit(`esign-post:${m.ip}`, 30, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429, headers: NO_STORE });
    const s = await findByToken(token);
    if (!s) return notFound();
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;

    if (s.envelope.status !== "sent") {
      return NextResponse.json({ error: "This document is no longer open for signing." }, { status: 409, headers: NO_STORE });
    }
    if (s.signer.decision) {
      return NextResponse.json({ error: "You have already responded to this document." }, { status: 409, headers: NO_STORE });
    }

    if (body.action === "otp") {
      if (!isEmailConfigured()) {
        return NextResponse.json({ error: "Email codes are not available yet. You can still sign with this private link." }, { status: 400, headers: NO_STORE });
      }
      const lim = await consumeRateLimit(`esign-otp:${s.signer.id}`, 5, 60 * 60_000);
      if (!lim.allowed) return NextResponse.json({ error: "Too many codes requested. Try again later." }, { status: 429, headers: NO_STORE });
      const otp = await issueOtp(s, m);
      await sendEmail({
        kind: "esign_code",
        to: s.signer.email,
        subject: "Your Stakethread signing code",
        heading: "Your signing code",
        text: `Enter this code to sign "${s.envelope.title}". It expires in 10 minutes.\n\nDon't share it with anyone, including the sender: it proves the signature is yours.`,
        code: otp,
        preheader: "Your one-time signing code (expires in 10 minutes)",
      });
      return NextResponse.json({ ok: true, sentTo: s.signer.email }, { headers: NO_STORE });
    }

    if (body.action !== "respond") return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: NO_STORE });

    const decision = body.decision as Decision;
    if (!RULE_DECISIONS[s.envelope.rule].includes(decision)) {
      return NextResponse.json({ error: "Choose one of the listed answers." }, { status: 400, headers: NO_STORE });
    }
    if (body.consent !== true) {
      return NextResponse.json({ error: "Please confirm that you agree to sign electronically." }, { status: 400, headers: NO_STORE });
    }
    if (body.documentHash !== s.envelope.bodyHash) {
      return NextResponse.json({ error: "The document changed after you opened it. Reload the page to see the latest version." }, { status: 409, headers: NO_STORE });
    }
    const signatureKind = body.signatureKind === "drawn" ? "drawn" : "typed";
    const signatureText = typeof body.signatureText === "string" ? body.signatureText.trim().slice(0, 120) : "";
    const signatureImage = signatureKind === "drawn" ? body.signatureImage : null;
    const needsSignature = decision !== "decline";
    if (needsSignature) {
      if (signatureKind === "typed" && signatureText.length < 2) {
        return NextResponse.json({ error: "Type your full name as your signature." }, { status: 400, headers: NO_STORE });
      }
      if (signatureKind === "drawn" && !validSignatureImage(signatureImage)) {
        return NextResponse.json({ error: "Draw your signature again; it could not be read." }, { status: 400, headers: NO_STORE });
      }
    }

    let verification: Verification;
    if (await accountMatches(req, s.signer.email)) {
      verification = "account";
    } else if (isEmailConfigured()) {
      const code = typeof body.otp === "string" ? body.otp : "";
      if (!code) return NextResponse.json({ error: "Enter the code we emailed you.", needOtp: true }, { status: 400, headers: NO_STORE });
      const r = await checkOtp(s, code);
      if (r !== "ok") {
        const msg = r === "locked" ? "Too many wrong codes. Request a new code." : r === "expired" ? "That code has expired. Request a new one." : "That code is not right. Check the email and try again.";
        return NextResponse.json({ error: msg, needOtp: true }, { status: 400, headers: NO_STORE });
      }
      verification = "email_otp";
    } else {
      verification = "link_only";
    }

    const ok = await recordResponse(
      s,
      {
        decision,
        comment: typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) : "",
        signatureKind: needsSignature ? signatureKind : null,
        signatureText: needsSignature ? signatureText || null : null,
        signatureImage: needsSignature && signatureKind === "drawn" ? (signatureImage as string) : null,
        verification,
      },
      m,
    );
    if (!ok) return NextResponse.json({ error: "You have already responded to this document." }, { status: 409, headers: NO_STORE });
    await auditSigner(req, s, decision === "decline" ? "esign.declined" : "esign.signed", `${s.signer.name} ${DECISION_LABEL[decision].toLowerCase()} "${s.envelope.title}" (${verification.replace("_", " ")})`);
    const fresh = await findByToken(token);
    return NextResponse.json(fresh ? await view(fresh) : { ok: true }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to record signature", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not record your response. Please try again." }, { status: 500, headers: NO_STORE });
  }
}
