"use client";

import { InstallAppButton } from "@/components/pwa/install-app-button";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { finishSignIn } from "@/lib/auth-client/session-switch";
import { Building2, Briefcase, PieChart } from "lucide-react";
import { Button, Field, Input, cn } from "@/components/ui/primitives";
import { AuthShell, FormError, FormSuccess, PasswordChecklist, PasswordInput, PasswordMatchHint, postJson } from "@/components/auth/auth-shell";
import { passwordPolicyErrors } from "@/lib/security/password-policy";
import { countryList } from "@/jurisdictions/countries";
import { globalPacksEnabled } from "@/jurisdictions/registry";

const noSubscribe = () => () => {};

/** A first guess at the sign-up country from the browser's time zone; India unless it clearly says otherwise. */
function guessCountry(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)/.test(tz)) return "CA";
    if (/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana)/.test(tz) || tz === "Pacific/Honolulu") return "US";
    if (tz === "Europe/London") return "GB";
  } catch {
    /* fall through */
  }
  return "IN";
}

export function GoogleLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.46a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.55-5.15 3.55-8.65z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.28A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.1z" />
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.1C6.22 6.87 8.87 4.76 12 4.76z" />
    </svg>
  );
}

export function notifyAuthChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("stakethread-auth-changed"));
}

type Mode = "login" | "register" | "forgot" | "mfa";

interface AuthProps {
  initialMode?: Mode;
  nextDest?: string;
  initialError?: string | null;
  googleConfigured?: boolean;
  demoEnabled?: boolean;
  inviteToken?: string | null;
  inviteEmailHint?: string | null;
}

export function AuthSecurityConsole({
  initialMode = "login",
  nextDest = "/dashboard",
  initialError = null,
  googleConfigured = false,
  demoEnabled = false,
  inviteToken = null,
  inviteEmailHint = null,
}: AuthProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);

  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<"practice" | "company" | "investor">("company");
  const [orgName, setOrgName] = useState("");
  // Guess from the browser's time zone after hydration (the server renders India), until the person picks one.
  const guessed = useSyncExternalStore(noSubscribe, guessCountry, () => "IN");
  const [picked, setCountry] = useState<string | null>(null);
  const country = picked ?? guessed;
  const countries = useMemo(() => (globalPacksEnabled() ? countryList() : []), []);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [accessCode, setAccessCode] = useState("");

  const go = (m: Mode) => {
    setError(null);
    setNotice(null);
    setConfirmPassword("");
    setMode(m);
  };

  const finish = async (dest?: string) => {
    if (inviteToken) await postJson("/api/invitations/accept", { token: inviteToken });
    // Full page load: the new account's menu and portal come fresh from the server, nothing kept from before.
    finishSignIn(dest || nextDest);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const onLogin = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await postJson<{ mfaRequired?: boolean; user?: { role?: string } }>("/api/auth/login", { email, password, next: nextDest });
      if (r.json.mfaRequired) {
        setPassword("");
        go("mfa");
        return;
      }
      if (!r.ok) throw new Error(r.json.error ?? "Incorrect email or password.");
      // Investor accounts live on /investor: go straight there instead of bouncing through /dashboard.
      await finish(nextDest === "/dashboard" && r.json.user?.role === "investor" ? "/investor" : undefined);
    });
  };

  const onMfa = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await postJson<{ next?: string; recoveryCodesRemaining?: number }>("/api/auth/mfa/challenge", { code });
      if (r.json && (r.json as { code?: string }).code === "mfa_expired") {
        go("login");
        throw new Error("Your sign-in timed out. Please enter your password again.");
      }
      if (!r.ok) throw new Error(r.json.error ?? "That code didn't work.");
      await finish(r.json.next);
    });
  };

  const onRegister = (e: FormEvent) => {
    e.preventDefault();
    const policy = passwordPolicyErrors(password, { email });
    if (policy.length) return setError(policy[0]!);
    if (password !== confirmPassword) return setError("The two passwords don't match. Retype the password in both fields.");
    void run(async () => {
      const r = await postJson("/api/auth/register", {
        name,
        email,
        password,
        accountType,
        organisationName: inviteToken || accountType === "investor" ? undefined : orgName,
        country: inviteToken || accountType === "investor" || !countries.length ? undefined : country,
        inviteToken: inviteToken ?? undefined,
        accessCode: inviteToken || accountType === "investor" || !accessCode.trim() ? undefined : accessCode.trim(),
        acceptTerms,
      });
      if (!r.ok) throw new Error(r.json.error ?? "We couldn't create your account.");
      finishSignIn(inviteToken ? nextDest : accountType === "investor" ? "/investor" : "/onboarding");
    });
  };

  const onForgot = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await postJson<{ message?: string }>("/api/auth/password/forgot", { email });
      if (!r.ok) throw new Error(r.json.error ?? "Please try again.");
      setNotice(r.json.message ?? "Check your inbox for a reset link.");
    });
  };

  const onDemo = () => {
    void run(async () => {
      const r = await postJson("/api/auth/google/demo", { profileId: "partner-cacs" });
      if (!r.ok) throw new Error(r.json.error ?? "Demo sign-in is unavailable.");
      await finish("/dashboard");
    });
  };

  const titles: Record<Mode, [string, string]> = {
    login: ["Sign in to Stakethread", "Welcome back."],
    register: [
      inviteToken ? "Create your account to join" : "Create your account",
      inviteToken ? "You've been invited. Set up your login to accept." : "Cap tables, registers and compliance for Indian companies.",
    ],
    forgot: ["Reset your password", "We'll email you a link to choose a new one."],
    mfa: ["Two-step verification", useRecovery ? "Enter one of your recovery codes." : "Enter the 6-digit code from your authenticator app."],
  };

  const googleHref = `/api/auth/google?returnTo=${encodeURIComponent(inviteToken ? `/auth/invite?token=${inviteToken}` : nextDest)}`;

  return (
    <AuthShell
      title={titles[mode][0]}
      subtitle={titles[mode][1]}
      footer={
        mode === "login" ? (
          <>
            New to Stakethread?{" "}
            <button type="button" onClick={() => go("register")} className="font-semibold text-fg hover:underline cursor-pointer">
              Create an account
            </button>
            <span className="mt-4 flex justify-center">
              <InstallAppButton variant="link" />
            </span>
          </>
        ) : mode === "register" ? (
          <>
            Already have an account?{" "}
            <button type="button" onClick={() => go("login")} className="font-semibold text-fg hover:underline cursor-pointer">
              Sign in
            </button>
          </>
        ) : (
          <button type="button" onClick={() => go("login")} className="font-semibold text-fg hover:underline cursor-pointer">
            Back to sign in
          </button>
        )
      }
    >
      <FormError message={error} />
      <FormSuccess message={notice} />

      {(mode === "login" || mode === "register") && googleConfigured && (
        <>
          <a
            href={googleHref}
            className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle h-9 text-[13px] font-medium text-fg transition"
          >
            <GoogleLogo className="h-4 w-4" />
            <span>Continue with Google</span>
          </a>
          <p className="text-[11px] leading-snug text-fg-muted">
            By continuing with Google you agree to the{" "}
            <Link href="/terms" className="underline hover:text-fg" target="_blank">Terms</Link> and consent to the processing
            described in the{" "}
            <Link href="/privacy-policy" className="underline hover:text-fg" target="_blank">Privacy Policy</Link>.
          </p>
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-line" />
            <span className="shrink mx-3 text-xs text-fg-faint">or</span>
            <div className="flex-grow border-t border-line" />
          </div>
        </>
      )}

      {mode === "login" && (
        <form onSubmit={onLogin} className="space-y-3.5">
          <Field label="Email">
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={inviteEmailHint ?? "name@company.com"} />
          </Field>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-fg-secondary">Password</span>
              <button type="button" onClick={() => go("forgot")} className="text-xs text-fg-muted hover:text-fg cursor-pointer">
                Forgot password?
              </button>
            </div>
            <PasswordInput label="Password" name="password" value={password} onChange={setPassword} autoComplete="current-password" />
          </div>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          {demoEnabled && (
            <Button type="button" variant="ghost" disabled={busy} onClick={onDemo} className="w-full">
              Explore the sample workspace
            </Button>
          )}
        </form>
      )}

      {mode === "mfa" && (
        <form onSubmit={onMfa} className="space-y-3.5">
          <Field label={useRecovery ? "Recovery code" : "Authentication code"}>
            <Input
              autoFocus
              required
              inputMode={useRecovery ? "text" : "numeric"}
              autoComplete="one-time-code"
              maxLength={useRecovery ? 11 : 6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={useRecovery ? "XXXXX-XXXXX" : "123456"}
              className="font-mono tracking-widest"
            />
          </Field>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Verifying…" : "Verify"}
          </Button>
          <button
            type="button"
            onClick={() => {
              setUseRecovery((v) => !v);
              setCode("");
            }}
            className="w-full text-xs text-fg-muted hover:text-fg cursor-pointer"
          >
            {useRecovery ? "Use your authenticator app instead" : "Lost your phone? Use a recovery code"}
          </button>
        </form>
      )}

      {mode === "forgot" && (
        <form onSubmit={onForgot} className="space-y-3.5">
          <Field label="Email">
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
          </Field>
          <Button type="submit" disabled={busy || Boolean(notice)} className="w-full">
            {busy ? "Sending…" : "Email me a reset link"}
          </Button>
        </form>
      )}

      {mode === "register" && (
        <form onSubmit={onRegister} className="space-y-3.5">
          {!inviteToken && (
            <div className="space-y-1.5">
            <p id="account-type-label" className="text-[13px] font-medium text-fg">Who is this account for?</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-labelledby="account-type-label">
              {(
                [
                  { v: "company", label: "My company", hint: "Founders and company teams. Opens your company workspace.", Icon: Briefcase },
                  { v: "practice", label: "My CA/CS firm", hint: "Many client companies. Opens your firm workspace.", Icon: Building2 },
                  { v: "investor", label: "I'm an investor", hint: "Shares or debentures you hold. Free.", Icon: PieChart },
                ] as const
              ).map(({ v, label, hint, Icon }) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={accountType === v}
                  onClick={() => setAccountType(v)}
                  className={cn(
                    "flex items-start gap-3 sm:block rounded-lg border p-3 text-left transition cursor-pointer",
                    accountType === v ? "border-fg/40 bg-surface-subtle ring-3 ring-fg/[0.05]" : "border-line hover:border-line-strong",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0 text-fg-secondary sm:mb-1.5" />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-fg">{label}</span>
                    <span className="block text-xs text-fg-muted leading-snug">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
            </div>
          )}
          <Field label="Full name">
            <Input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Work email" hint={inviteEmailHint ? `Use the address your invitation was sent to (${inviteEmailHint}).` : undefined}>
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
          </Field>
          {!inviteToken && accountType === "investor" && (
            <p className="text-[13px] text-fg-secondary">
              Free for investors. Use the email the company has for you: companies you hold in appear in your investor view once they link
              you, with your holdings, share certificates and their updates.
            </p>
          )}
          {!inviteToken && accountType !== "investor" && (
            <Field label={accountType === "company" ? "Company name" : "Firm name"}>
              <Input
                required
                autoComplete="organization"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={accountType === "company" ? "Acme Technologies Pvt Ltd" : "Sharma & Associates"}
              />
            </Field>
          )}
          {!inviteToken && accountType !== "investor" && countries.length > 0 && (
            <Field
              label={accountType === "company" ? "Country where the company is registered" : "Country your firm works in"}
              hint="Sets the currency, registers, filings and templates. You can set each company's country later."
            >
              <select className="field w-full" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country">
                {countries.map((c) => (
                  <option key={c.code} value={c.code} suppressHydrationWarning>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!inviteToken && accountType !== "investor" && (
            <Field label="Access code (optional)" hint="If we gave you a code, enter it for full access. Leave it empty to start the free trial.">
              <Input
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={64}
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="ST-XXXXX-XXXXX-XXXXX-XXXXX"
              />
            </Field>
          )}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">Password</span>
            <PasswordInput label="Password" name="new-password" value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordChecklist password={password} email={email} />
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">Confirm password</span>
            <PasswordInput
              label="Confirm password"
              name="confirm-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              invalid={Boolean(confirmPassword) && confirmPassword !== password}
            />
            <PasswordMatchHint password={password} confirm={confirmPassword} />
          </div>
          <label className="flex items-start gap-2 text-xs text-fg-secondary">
            <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5" required />
            <span>
              I agree to the{" "}
              <Link href="/terms" className="underline hover:text-fg" target="_blank">Terms</Link> and{" "}
              <Link href="/privacy-policy" className="underline hover:text-fg" target="_blank">Privacy Policy</Link>.
            </span>
          </label>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Creating account…" : "Create account"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
