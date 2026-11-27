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
  LockKeyhole,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Zap,
} from "lucide-react";
import { DEMO_GOOGLE_PROFILES } from "@/lib/security/google-profiles";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";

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

  const handleContinueWithGoogle = () => {
    setFeedback(null);
    if (googleConfigured) {
      window.location.assign(`${window.location.origin}/api/auth/google?returnTo=/portal`);
      return;
    }
    setSandboxOpen((o) => !o);
  };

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
      router.push("/portal");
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
      router.push("/portal");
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
      router.push("/portal");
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
      router.push("/portal");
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
    setFeedback({ tone: "ok", msg: "Signed out cleanly. You can sign back in anytime." });
    setBusy(false);
  };

  const copyCallbackUri = async () => {
    await navigator.clipboard.writeText(callbackUrl);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 1800);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="text-center max-w-2xl mx-auto space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 px-3 py-1 text-xs font-medium text-[#0071e3] dark:text-[#2997ff]">
          <LockKeyhole className="h-3.5 w-3.5" />
          <span>Zero-Trust Identity · Google OAuth 2.0 + PKCE + RFC 6238 MFA</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
          Sign in to SutraLedger Portal
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Manage your CA/CS practice, 5 synthetic Indian startup cap tables, secretarial draft sign-offs, and watermarked data rooms from one unified portal.
        </p>
      </div>

      {feedback && (
        <div
          className={`max-w-xl mx-auto rounded-2xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.tone === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.tone === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {loading ? (
        <Card className="max-w-xl mx-auto p-10 text-center text-xs text-zinc-500">Checking session…</Card>
      ) : user ? (
        <Card className="max-w-xl mx-auto p-7 space-y-5 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center font-semibold text-base">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Signed in as {user.name}</h2>
            <p className="text-xs text-zinc-500">
              {user.email} · <span className="uppercase font-medium">{user.role}</span> ·{" "}
              {user.authProvider === "google"
                ? "Google OAuth"
                : user.authProvider === "google-sandbox"
                  ? "Google Demo Sandbox"
                  : "Email & Password"}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <Link
              href="/portal"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-5 py-2.5 text-sm font-medium hover:opacity-90 transition"
            >
              Open Management Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Button variant="secondary" disabled={busy} onClick={handleSignOut}>
              Sign Out &amp; Switch Account
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start max-w-5xl mx-auto">
          {/* Primary Sign-In / Sign-Up Card */}
          <Card className="lg:col-span-7 p-6 sm:p-7 space-y-5">
            {/* Primary Continue with Google Button */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleContinueWithGoogle}
                className="w-full flex items-center justify-center gap-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/90 px-4 py-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50 shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                <GoogleLogo className="h-5 w-5" />
                <span>{googleConfigured ? "Continue with Google" : "Continue with Google (Demo Sandbox)"}</span>
                {!googleConfigured && (
                  <Badge tone="blue" className="ml-1 text-[10px]">
                    Instant Picker
                  </Badge>
                )}
              </button>

              {/* Inline Google Demo Sandbox Picker */}
              {!googleConfigured && sandboxOpen && (
                <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/25 p-4 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />
                        Choose a Google Account (Demo Sandbox)
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Creates/links a real DB user row, logs a SHA-256 audit entry, and issues a signed HttpOnly session cookie.
                      </p>
                    </div>
                    <Badge tone="amber">Sandbox</Badge>
                  </div>

                  <div className="space-y-2">
                    {DEMO_GOOGLE_PROFILES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={busy}
                        onClick={() => loginWithSandboxProfile({ profileId: p.id })}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-left hover:border-[#0071e3] dark:hover:border-[#2997ff] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-8 w-8 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center text-xs font-semibold shrink-0">
                            {p.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">{p.name}</p>
                            <p className="text-[11px] text-zinc-500 truncate">{p.email} · {p.subtitle}</p>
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
                    className="pt-3 border-t border-sky-200/70 dark:border-sky-800/50 space-y-2.5"
                  >
                    <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Or sign up with any custom synthetic Google email:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        required
                        placeholder="Full name"
                        value={customGoogleName}
                        onChange={(e) => setCustomGoogleName(e.target.value)}
                      />
                      <Input
                        required
                        type="email"
                        placeholder="you@gmail.com"
                        value={customGoogleEmail}
                        onChange={(e) => setCustomGoogleEmail(e.target.value)}
                      />
                      <Select
                        value={customGoogleRole}
                        onChange={(e) => setCustomGoogleRole(e.target.value as "ca_cs" | "founder")}
                      >
                        <option value="ca_cs">CA/CS Practice</option>
                        <option value="founder">Startup Founder</option>
                      </Select>
                    </div>
                    <Button type="submit" size="sm" disabled={busy} className="w-full">
                      Continue with Custom Google Profile
                    </Button>
                  </form>
                </div>
              )}

              {/* 1-Click Demo Operator Login */}
              <button
                type="button"
                disabled={busy}
                onClick={handleOneClickDemoLogin}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 px-4 py-2.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>1-Click Demo Operator Login (CS Ananya Kulkarni · Synthetic)</span>
              </button>
            </div>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
              <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-zinc-400">or email &amp; password</span>
              <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
            </div>

            {/* Sign In / Create Account Tabs */}
            <div className="inline-flex rounded-full bg-zinc-100 dark:bg-zinc-900 p-1 border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setTab("login")}
                className={`rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === "login" ? "bg-white dark:bg-zinc-800 shadow-xs text-zinc-950 dark:text-white" : "text-zinc-500"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab("register")}
                className={`rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === "register" ? "bg-white dark:bg-zinc-800 shadow-xs text-zinc-950 dark:text-white" : "text-zinc-500"
                }`}
              >
                Create Account
              </button>
            </div>

            {tab === "login" ? (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <Field label="Work Email">
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cs.lead@sutraledger.demo"
                  />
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>
                {(mfaPrompted || totpCode) && (
                  <Field label="6-Digit Authenticator Code (RFC 6238 TOTP)">
                    <Input
                      inputMode="numeric"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="123456"
                    />
                  </Field>
                )}
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Signing In…" : "Sign In to Portal"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <Field label="Full Name">
                  <Input
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Priya Nair, ACS"
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Work Email">
                    <Input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="priya@firm.in"
                    />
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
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
          </Card>

          {/* Right Column: Live Google OAuth Setup + Security Guarantees */}
          <div className="lg:col-span-5 space-y-4">
            <NoticeBanner tone="blue" title="Zero-Friction Local Demo Access Preserved">
              You can browse all 5 synthetic Indian startups without signing in, or sign in via Google / Demo Login to unlock personalized `/portal` profile, MFA, password, and practice management.
            </NoticeBanner>

            <Card className="p-5 space-y-3">
              <button
                type="button"
                onClick={() => setOauthSetupOpen((o) => !o)}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <GoogleLogo className="h-4 w-4" />
                  <span className="text-xs font-semibold">Connect Live Google OAuth 2.0</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone={googleConfigured ? "emerald" : "neutral"}>
                    {googleConfigured ? "Live Active" : "Sandbox Mode"}
                  </Badge>
                  <ChevronDown className={`h-4 w-4 text-zinc-400 transition-transform ${oauthSetupOpen ? "rotate-180" : ""}`} />
                </div>
              </button>

              {oauthSetupOpen && (
                <div className="space-y-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70 text-xs text-zinc-600 dark:text-zinc-300">
                  <p className="leading-relaxed">
                    To switch from Demo Sandbox to live Google Cloud OAuth 2.0 / OIDC with PKCE (`S256`), set{" "}
                    <code className="font-mono text-[11px]">GOOGLE_CLIENT_ID</code> and{" "}
                    <code className="font-mono text-[11px]">GOOGLE_CLIENT_SECRET</code> and add this Authorized Redirect URI in Google Cloud Console:
                  </p>
                  <div className="flex items-center gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2">
                    <code className="text-[11px] font-mono break-all flex-1 text-zinc-800 dark:text-zinc-200">
                      {callbackUrl || "/api/auth/google/callback"}
                    </code>
                    <button
                      type="button"
                      onClick={copyCallbackUri}
                      aria-label="Copy Google callback URI"
                      className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
                    >
                      {copiedUri ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-semibold tracking-tight">Enterprise Identity Hardening</h3>
              <ul className="space-y-1.5 text-zinc-600 dark:text-zinc-300 list-disc pl-4 leading-relaxed">
                <li><strong>Google OAuth 2.0 + PKCE (S256)</strong> with signed short-lived state/nonce cookies.</li>
                <li><strong>Salted scrypt + Constant-Work Anti-Enumeration</strong> &amp; progressive brute-force lockout.</li>
                <li><strong>RFC 6238 TOTP MFA</strong> secrets encrypted via AES-256-GCM + AAD binding.</li>
                <li><strong>SHA-256 Audit Chain</strong> logging every sign-up, login, profile update, and revocation.</li>
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
