import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { createOrganisation, retireSandboxAccount } from "@/lib/access/accounts";
import { parseJson, respondWithNewSession, serverError } from "@/lib/access/http";
import { acceptInvitation, findPendingInvitation } from "@/lib/access/invitations";
import { sendVerificationEmail } from "@/lib/access/tokens";
import { clientIpFromRequest, hashPassword, passwordPolicyErrors, runDummyPasswordWork } from "@/lib/security/auth";
import { consumeRateLimit } from "@/lib/security/throttle";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { POLICY_VERSIONS } from "@/lib/legal/company";
import { BREACHED_PASSWORD_MESSAGE, isBreachedPassword } from "@/lib/security/breached-password";
import { PASSWORD_TOO_LONG_MESSAGE } from "@/lib/security/password-policy";
import { isCountryCode } from "@/jurisdictions/countries";
import { globalPacksEnabled } from "@/jurisdictions/registry";
import { ACCESS_CODE_INVALID_MESSAGE, checkAccessCode, redeemAccessCode } from "@/lib/billing/access-codes";
import { recordReferral } from "@/lib/partners/store";
import { isPartnerCode, REF_COOKIE } from "@/lib/partners/terms";

/** Links the new workspace to the CA/CS partner who referred it. Never blocks sign-up. */
async function attributeReferral(req: Request, typed: string | undefined, firmId: string, userId: string, userName: string) {
  try {
    const cookie = /(?:^|;\s*)st_ref=([A-Z0-9]{6,12})/.exec(req.headers.get("cookie") ?? "")?.[1];
    const code = isPartnerCode(typed) ? typed : cookie;
    if (!code) return;
    if (await recordReferral({ code, referredFirmId: firmId, referredUserId: userId, source: isPartnerCode(typed) ? "code" : "link" })) {
      await appendAuditEntry({
        actor: userName,
        action: "partner.referral_recorded",
        resourceType: "firm",
        resourceId: firmId,
        summary: "Workspace referred by a Stakethread partner firm",
        metadata: { source: isPartnerCode(typed) ? "code" : "link", cookie: REF_COOKIE },
        silentRealtime: true,
      });
    }
  } catch {
    /* referral is best-effort */
  }
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  // The real limit (128 characters) is checked by the password policy, which counts emoji and accents as one.
  password: z.string().min(1, "Choose a password.").max(512, PASSWORD_TOO_LONG_MESSAGE),
  /** "investor": shareholders and debenture holders. No workspace of their own; companies they hold in link them. */
  accountType: z.enum(["practice", "company", "investor"]).default("practice"),
  organisationName: z.string().trim().max(160).optional(),
  /** Country of the company (or the firm's home country). Decides currency, formats, registers and filings. */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .refine((c) => c === undefined || isCountryCode(c), "Choose a country from the list."),
  inviteToken: z.string().trim().max(200).optional(),
  /** Optional: a valid code gives the new workspace full access straight away. Ignored when joining by invitation. */
  accessCode: z.string().trim().max(64).optional(),
  /** Optional: a CA/CS partner's code (also read from the referral-link cookie). */
  partnerCode: z.string().trim().toUpperCase().max(16).optional(),
  acceptTerms: z.literal(true, { error: "Please accept the Terms and Privacy Policy." }),
});

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, registerSchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;

    const policy = passwordPolicyErrors(d.password, { email: d.email, name: d.name });
    if (policy.length) return NextResponse.json({ error: policy[0], details: { password: policy } }, { status: 400 });

    // Count only attempts that pass the cheap checks above. Otherwise someone fixing a too-short password a few
    // times (or a whole office behind one IP) used up the hourly allowance before creating any account.
    const rl = await consumeRateLimit(`register-ip:${clientIpFromRequest(req)}`, 10, 60 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many sign-ups from this network. Try again later." },
        { status: 429, headers: { "retry-after": String(rl.retryAfterSec) } },
      );
    }
    if (await isBreachedPassword(d.password)) {
      return NextResponse.json({ error: BREACHED_PASSWORD_MESSAGE, details: { password: [BREACHED_PASSWORD_MESSAGE] } }, { status: 400 });
    }

    const invite = d.inviteToken ? await findPendingInvitation(d.inviteToken) : null;
    if (d.inviteToken && !invite) {
      return NextResponse.json({ error: "This invitation link is invalid or has expired. Ask for a new one." }, { status: 400 });
    }
    const isInvestor = !invite && d.accountType === "investor";
    if (!invite && !isInvestor && (!d.organisationName || d.organisationName.length < 2)) {
      return NextResponse.json(
        { error: d.accountType === "company" ? "Enter your company's name." : "Enter your firm's name." },
        { status: 400 },
      );
    }

    const db = await getDb();
    const accessCode = !invite && !isInvestor && d.accessCode ? d.accessCode : null;
    if (accessCode) {
      // Separate, tighter budget for codes so they can't be guessed through sign-up.
      const codeRl = await consumeRateLimit(`access-code-ip:${clientIpFromRequest(req)}`, 10, 60 * 60_000);
      if (!codeRl.allowed) {
        return NextResponse.json(
          { error: "Too many access code attempts. Try again in an hour, or sign up without a code." },
          { status: 429, headers: { "retry-after": String(codeRl.retryAfterSec) } },
        );
      }
      if (!(await checkAccessCode(db, accessCode))) {
        return NextResponse.json({ error: ACCESS_CODE_INVALID_MESSAGE, details: { accessCode: [ACCESS_CODE_INVALID_MESSAGE] } }, { status: 400 });
      }
    }
    await retireSandboxAccount(d.email);
    const [existing] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, d.email)).limit(1);
    if (existing) {
      runDummyPasswordWork(d.password);
      return NextResponse.json(
        { error: "We couldn't create an account with these details. If you already have one, sign in or reset your password." },
        { status: 409 },
      );
    }

    const [created] = await db
      .insert(schema.workspaceUsers)
      .values({
        email: d.email,
        name: d.name,
        role: invite ? invite.i.role : d.accountType === "company" ? "founder" : d.accountType === "investor" ? "investor" : "ca_cs",
        firmName: "",
        passwordHash: hashPassword(d.password),
        mfaEnabled: false,
        sessionVersion: 1,
      })
      .returning();
    let user = created!;
    let accessGranted = false;

    if (invite && d.inviteToken) {
      const accepted = await acceptInvitation(d.inviteToken, user);
      if (!accepted.ok) {
        // Account exists but invite was for another address: give them their own workspace instead.
        await createOrganisation({ name: `${d.name.split(/\s+/)[0]}'s workspace`, kind: "practice", ownerId: user.id });
      }
    } else if (isInvestor) {
      // Investors use the platform free and need no workspace: companies they hold in link them (see src/lib/investor).
    } else {
      const country = globalPacksEnabled() && d.country ? d.country : "IN";
      const firm = await createOrganisation({ name: d.organisationName!, kind: d.accountType as "practice" | "company", country, ownerId: user.id });
      await appendAuditEntry({
        actor: `${user.name} (owner)`,
        action: "org.created",
        resourceType: "firm",
        resourceId: firm.id,
        summary: `Created organisation "${firm.name}"`,
        metadata: { kind: firm.kind, country: firm.country },
        silentRealtime: true,
      });
      await attributeReferral(req, d.partnerCode, firm.id, user.id, user.name);
      if (accessCode) {
        const r = await redeemAccessCode(db, { code: accessCode, orgId: firm.id, userId: user.id });
        await appendAuditEntry({
          actor: `${user.name} (owner)`,
          action: r.ok ? "billing.access_code_redeemed" : "billing.access_code_rejected",
          resourceType: "firm",
          resourceId: firm.id,
          summary: r.ok ? "Full access unlocked with an access code at sign-up" : "An access code was entered at sign-up but was used up",
          metadata: r.ok ? { codeId: r.codeId, plan: r.plan } : {},
          silentRealtime: true,
        });
        accessGranted = r.ok;
      }
    }

    const [fresh] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, user.id)).limit(1);
    user = fresh!;
    if (!user.emailVerifiedAt) await sendVerificationEmail(req, user);

    await appendAuditEntry({
      actor: `${user.name}`,
      action: "auth.user_registered",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `New account created for ${user.name}${invite ? " from an invitation" : ""}`,
      // DPDP Act s.6: keep a record of the consent given and the notice version shown.
      metadata: { viaInvite: Boolean(invite), consent: { termsVersion: POLICY_VERSIONS.terms, privacyVersion: POLICY_VERSIONS.privacy, at: new Date().toISOString() } },
      silentRealtime: true,
    });

    return respondWithNewSession(req, user, {
      mfaVerified: true,
      authMethod: "password",
      status: 201,
      body: { emailVerificationSent: !user.emailVerifiedAt, accessCodeApplied: accessGranted },
    });
  } catch (err) {
    return serverError(err, "Registration");
  }
}
