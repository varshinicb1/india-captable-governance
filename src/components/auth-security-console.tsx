"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Zap,
} from "lucide-react";
import { DEMO_GOOGLE_PROFILES } from "@/lib/security/google-profiles";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";

interface UserInfo {
  id: string;
  email: string;
  name: string;
  role: string;
  authProvider?: string;
  firmName?: string;
  mfaEnabled: boolean;
  sessionVersion: number;
}

export function GoogleLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.46a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.55-5.15 3.55-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.1C6.22 6.87 8.87 4.76 12 4.76z"
      />
    </svg>
  );
}

export function notifyAuthChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("sutraledger-auth-changed"));
  }
}

export function AuthSecurityConsole() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialError = searchParams.get("error");
  const nextDest = searchParams.get("next") || "/dashboard";
  const initialSandboxOpen = searchParams.get("google") === "sandbox";

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState("");
  const [tab, setTab] = useState<"login" | "register">("login");

  const [sandboxOpen, setSandboxOpen] = useState(initialSandboxOpen);
  const [oauthSetupOpen, setOauthSetupOpen] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);

  const [customGoogleName, setCustomGoogleName] = useState("");
  const [customGoogleEmail, setCustomGoogleEmail] = useState("");
  const [customGoogleRole, setCustomGoogleRole] = useState<"ca_cs" | "founder">("ca_cs");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [mfaPrompted, setMfaPrompted] = useState(false);

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regRole, setRegRole] = useState<"ca_cs" | "founder">("ca_cs");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(
    initialError ? { tone: "err", msg: initialError } : null,
  );

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              authenticated: boolean;
              googleOAuthConfigured: boolean;
              callbackUrl: string;
              user: UserInfo | null;
            }>)
          : null,
      )
      .then((json) => {
        if (active && json) {
          setUser(json.authenticated ? json.user : null);
          setGoogleConfigured(Boolean(json.googleOAuthConfigured));
          setCallbackUrl(json.callbackUrl || `${window.location.origin}/api/auth/google/callback`);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loginWithSandboxProfile = async (payload: {
    profileId?: string;
    name?: string;
    email?: string;
    role?: "ca_cs" | "founder";
  }) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/google/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; user?: UserInfo; error?: string };
      if (!res.ok || !json.user) throw new Error(json.error ?? "Google Sandbox sign-in failed");
      setUser(json.user);
      notifyAuthChanged();
      router.push(nextDest);
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Google Sandbox sign-in failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleOneClickDemoLogin = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "cs.lead@sutraledger.demo", password: "DemoSecure#2026" }),
      });
      const json = (await res.json()) as { user?: UserInfo; error?: string; mfaRequired?: boolean };
      if (!res.ok) {
        if (json.mfaRequired) {
          setEmail("cs.lead@sutraledger.demo");
          setPassword("DemoSecure#2026");
          setMfaPrompted(true);
        }
        throw new Error(json.error ?? "Demo login failed");
      }
      setUser(json.user ?? null);
      notifyAuthChanged();
      router.push(nextDest);
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Demo login failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, totpCode: totpCode || undefined }),
      });
      const json = (await res.json()) as { user?: UserInfo; error?: string; mfaRequired?: boolean };
      if (!res.ok) {
        if (json.mfaRequired) setMfaPrompted(true);
        throw new Error(json.error ?? "Sign-in failed");
      }
      setUser(json.user ?? null);
      notifyAuthChanged();
      router.push(nextDest);
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Sign-in failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: regName, email: regEmail, role: regRole, password: regPassword }),
      });
      const json = (await res.json()) as { user?: UserInfo; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Registration failed");
      setUser(json.user ?? null);
      notifyAuthChanged();
      router.push(nextDest);
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Registration failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    notifyAuthChanged();
    setFeedback({ tone: "ok", msg: "Signed out cleanly." });
    setBusy(false);
  };

  const copyCallbackUri = async () => {
    await navigator.clipboard.writeText(callbackUrl);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 1800);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-8 py-10 space-y-6">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.tone === "ok"
              ? "bg-emerald-50/90 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50/90 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.tone === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {loading ? (
        <Card className="max-w-lg mx-auto p-12 text-center text-xs text-[#787670]">Checking session…</Card>
      ) : user ? (
        <Card className="max-w-lg mx-auto p-8 space-y-5 text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf] flex items-center justify-center font-semibold">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="space-y-1">
            <h1 className="font-editorial text-3xl text-[#141413] dark:text-[#f5f4f0]">Signed in as {user.name}</h1>
            <p className="text-xs text-[#787670]">
              {user.email} · <span className="uppercase font-medium">{user.role}</span>
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <Link
              href="/portal"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] px-5 py-2.5 text-sm font-semibold hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] transition"
            >
              Open Management Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Button variant="secondary" disabled={busy} onClick={handleSignOut}>
              Sign Out &amp; Switch
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Editorial Private-Banking Panel */}
          <div className="lg:col-span-5 rounded-2xl bg-[#111514] dark:bg-[#0e1413] text-[#f5f4f0] p-8 flex flex-col justify-between gap-8 border border-white/[0.08]">
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 text-xs text-[#5eead4]">
                <Scale className="h-4 w-4" />
                <span className="font-medium tracking-wide uppercase text-[11px]">SutraLedger Private Governance</span>
              </div>
              <h1 className="font-editorial text-4xl leading-[1.08] text-white">
                Institutional equity &amp; secretarial control for Indian startups.
              </h1>
              <p className="text-xs text-[#a8b0ba] leading-relaxed">
                Sign in with Google or email to personalize your practice portal, enroll RFC 6238 TOTP MFA, sign off on Companies Act drafts, and audit every mutation on the SHA-256 hash chain.
              </p>
            </div>

            <div className="space-y-3 pt-6 border-t border-white/10 text-xs text-[#c7cdd6]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#14b8a6] shrink-0 mt-0.5" />
                <span>Envelope AES-256-GCM encryption at rest with per-startup HKDF-SHA256 DEKs &amp; AAD binding.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#14b8a6] shrink-0 mt-0.5" />
                <span>Sign in with Google OAuth 2.0 (S256 PKCE) or email &amp; password to access your multi-entity workspace.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#14b8a6] shrink-0 mt-0.5" />
                <span>Zero-friction local demo browsing remains available without signing in.</span>
              </div>
            </div>
          </div>

          {/* Right Auth Form Card */}
          <Card className="lg:col-span-7 p-6 sm:p-8 space-y-5">
            <div className="space-y-3">
              {googleConfigured ? (
                <a
                  href={`/api/auth/google?returnTo=${encodeURIComponent(nextDest)}`}
                  className="w-full flex items-center justify-center gap-3 rounded-xl border border-black/[0.12] dark:border-white/[0.12] bg-white dark:bg-[#171c24] hover:bg-[#f4f2ed] dark:hover:bg-[#1f2630] px-4 py-3 text-sm font-semibold text-[#141413] dark:text-[#f5f4f0] shadow-2xs transition"
                >
                  <GoogleLogo className="h-5 w-5" />
                  <span>Continue with Google</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFeedback(null);
                    setSandboxOpen((o) => !o);
                  }}
                  className="w-full flex items-center justify-center gap-3 rounded-xl border border-black/[0.12] dark:border-white/[0.12] bg-white dark:bg-[#171c24] hover:bg-[#f4f2ed] dark:hover:bg-[#1f2630] px-4 py-3 text-sm font-semibold text-[#141413] dark:text-[#f5f4f0] shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  <GoogleLogo className="h-5 w-5" />
                  <span>Continue with Google (Demo Sandbox)</span>
                </button>
              )}

              {!googleConfigured && sandboxOpen && (
                <div className="rounded-xl border border-[#0f766e]/25 dark:border-[#14b8a6]/30 bg-[#f8f7f4] dark:bg-[#0e1116] p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
                        Select a Google Account (Demo Sandbox)
                      </p>
                      <p className="text-[11px] text-[#787670]">
                        Upserts a real DB user, writes a SHA-256 audit entry, and sets a signed HttpOnly session.
                      </p>
                    </div>
                    <Badge tone="blue">Sandbox</Badge>
                  </div>

                  <div className="space-y-2">
                    {DEMO_GOOGLE_PROFILES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={busy}
                        onClick={() => loginWithSandboxProfile({ profileId: p.id })}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#141820] px-3.5 py-2.5 text-left hover:border-[#0f766e] dark:hover:border-[#14b8a6] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-8 w-8 rounded-lg bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] flex items-center justify-center text-xs font-semibold shrink-0">
                            {p.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{p.name}</p>
                            <p className="text-[11px] text-[#787670] truncate">{p.email}</p>
                          </div>
                        </div>
                        <Badge tone={p.role === "ca_cs" ? "violet" : "blue"}>
                          {p.role === "ca_cs" ? "CA/CS" : "Founder"}
                        </Badge>
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loginWithSandboxProfile({
                        name: customGoogleName,
                        email: customGoogleEmail,
                        role: customGoogleRole,
                      });
                    }}
                    className="pt-3 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2.5"
                  >
                    <p className="text-[11px] font-medium text-[#52514c] dark:text-[#a8b0ba]">
                      Or enter any custom synthetic Google email:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input required placeholder="Full name" value={customGoogleName} onChange={(e) => setCustomGoogleName(e.target.value)} />
                      <Input required type="email" placeholder="you@gmail.com" value={customGoogleEmail} onChange={(e) => setCustomGoogleEmail(e.target.value)} />
                      <Select value={customGoogleRole} onChange={(e) => setCustomGoogleRole(e.target.value as "ca_cs" | "founder")}>
                        <option value="ca_cs">CA/CS Practice</option>
                        <option value="founder">Startup Founder</option>
                      </Select>
                    </div>
                    <Button type="submit" size="sm" disabled={busy} className="w-full">
                      Continue with Custom Profile
                    </Button>
                  </form>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleOneClickDemoLogin}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#141413] dark:bg-[#f5f4f0] text-white dark:text-[#0a0c0f] hover:opacity-90 px-4 py-2.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>1-Click Demo Operator Login (CS Ananya Kulkarni)</span>
              </button>
            </div>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-black/[0.07] dark:border-white/[0.08]" />
              <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#8c8a84]">or email &amp; password</span>
              <div className="flex-grow border-t border-black/[0.07] dark:border-white/[0.08]" />
            </div>

            <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => setTab("login")}
                className={`rounded-lg px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === "login" ? "bg-white dark:bg-[#1a2029] shadow-2xs text-[#141413] dark:text-[#f5f4f0]" : "text-[#787670]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab("register")}
                className={`rounded-lg px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === "register" ? "bg-white dark:bg-[#1a2029] shadow-2xs text-[#141413] dark:text-[#f5f4f0]" : "text-[#787670]"
                }`}
              >
                Create Account
              </button>
            </div>

            {tab === "login" ? (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <Field label="Work Email">
                  <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cs.lead@sutraledger.demo" />
                </Field>
                <Field label="Password">
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c8a84] hover:text-[#141413] dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>
                {(mfaPrompted || totpCode) && (
                  <Field label="6-Digit Authenticator Code (TOTP)">
                    <Input inputMode="numeric" maxLength={6} value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="123456" />
                  </Field>
                )}
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Signing In…" : "Sign In to Portal"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <Field label="Full Name">
                  <Input required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="e.g. Priya Nair, ACS" />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Work Email">
                    <Input type="email" required value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="priya@firm.in" />
                  </Field>
                  <Field label="Workspace Persona">
                    <Select value={regRole} onChange={(e) => setRegRole(e.target.value as "ca_cs" | "founder")}>
                      <option value="ca_cs">CA / CS Practice</option>
                      <option value="founder">Startup Founder</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Strong Password" hint="Min 10 characters with uppercase, lowercase, and digit">
                  <div className="relative">
                    <Input
                      type={showRegPassword ? "text" : "password"}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((s) => !s)}
                      aria-label={showRegPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c8a84] hover:text-[#141413] dark:hover:text-white cursor-pointer"
                    >
                      {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>
                <Button type="submit" disabled={busy} className="w-full">
                  <UserPlus className="h-3.5 w-3.5" />
                  {busy ? "Creating Account…" : "Create Account & Open Portal"}
                </Button>
              </form>
            )}

            {/* Collapsible Live Google OAuth Configuration */}
            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => setOauthSetupOpen((o) => !o)}
                className="w-full flex items-center justify-between text-left text-xs text-[#52514c] dark:text-[#98a1ab] hover:text-[#141413] dark:hover:text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <GoogleLogo className="h-3.5 w-3.5" />
                  Connect Live Google OAuth ({googleConfigured ? "Active" : "Sandbox Mode"})
                </span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${oauthSetupOpen ? "rotate-180" : ""}`} />
              </button>
              {oauthSetupOpen && (
                <div className="mt-3 space-y-2 text-[11px] text-[#787670]">
                  <p>
                    Set <code className="font-mono">GOOGLE_CLIENT_ID</code> &amp; <code className="font-mono">GOOGLE_CLIENT_SECRET</code> and add this Authorized Redirect URI:
                  </p>
                  <div className="flex items-center gap-2 rounded-lg bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.08] dark:border-white/[0.08] px-3 py-2">
                    <code className="font-mono break-all flex-1 text-[#141413] dark:text-[#f5f4f0]">
                      {callbackUrl || "/api/auth/google/callback"}
                    </code>
                    <button type="button" onClick={copyCallbackUri} aria-label="Copy callback URI" className="cursor-pointer">
                      {copiedUri ? <Check className="h-3.5 w-3.5 text-[#0f766e]" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
