"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, LockKeyhole, LogOut, ShieldAlert, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";

interface UserInfo {
  id: string;
  email: string;
  name: string;
  role: string;
  mfaEnabled: boolean;
  mfaVerified?: boolean;
  sessionVersion: number;
}

export function AuthSecurityConsole() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [tab, setTab] = useState<"login" | "register">("login");

  const [email, setEmail] = useState("cs.lead@sutraledger.demo");
  const [password, setPassword] = useState("DemoSecure#2026");
  const [totpCode, setTotpCode] = useState("");
  const [mfaPrompted, setMfaPrompted] = useState(false);

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regRole, setRegRole] = useState("ca_cs");
  const [regPassword, setRegPassword] = useState("");

  const [enrollData, setEnrollData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

  const loadMe = async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { authenticated: boolean; user: UserInfo | null };
        setUser(json.authenticated ? json.user : null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ authenticated: boolean; user: UserInfo | null }>) : null))
      .then((json) => {
        if (active && json) setUser(json.authenticated ? json.user : null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      setTotpCode("");
      setMfaPrompted(false);
      setFeedback({ tone: "ok", msg: "Signed in with HMAC-SHA256 HttpOnly session cookie." });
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
      setFeedback({ tone: "ok", msg: "Hardened operator account created with salted scrypt password hash." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Registration failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setEnrollData(null);
    setFeedback({ tone: "ok", msg: "Signed out cleanly. Zero-friction local demo workspace remains available." });
    setBusy(false);
  };

  const startMfaEnroll = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/mfa/enroll", { method: "POST" });
      const json = (await res.json()) as { secret?: string; otpauthUri?: string; error?: string };
      if (!res.ok || !json.secret) throw new Error(json.error ?? "MFA enrollment failed");
      setEnrollData({ secret: json.secret, otpauthUri: json.otpauthUri ?? "" });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "MFA enrollment failed" });
    } finally {
      setBusy(false);
    }
  };

  const confirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: verifyCode }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Invalid TOTP code");
      setEnrollData(null);
      setVerifyCode("");
      await loadMe();
      setFeedback({ tone: "ok", msg: "RFC 6238 TOTP MFA is now active and encrypted at rest via AES-256-GCM." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Verification failed" });
    } finally {
      setBusy(false);
    }
  };

  const revokeAll = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/revoke-all", { method: "POST" });
      const json = (await res.json()) as { sessionVersion?: number; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Revocation failed");
      setUser(null);
      setEnrollData(null);
      setFeedback({
        tone: "ok",
        msg: `All active sessions globally revoked (sessionVersion bumped to v${json.sessionVersion}). Every prior cookie is now cryptographically rejected.`,
      });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Revocation failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-violet-600 dark:text-violet-400">
          <LockKeyhole className="h-3.5 w-3.5" />
          <span>Zero-Trust Identity &amp; Session Hardening</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
          Workspace Auth, TOTP MFA &amp; Session Control
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
          Salted <code className="font-mono text-xs">scrypt</code> password hashing, constant-work anti-enumeration, progressive brute-force lockout, HMAC-SHA256 HttpOnly sessions, 160-bit Base32 RFC 6238 TOTP MFA, and instant global session revocation.
        </p>
      </div>

      <NoticeBanner tone="blue" title="Zero-Friction Local Demo Access Preserved">
        You can explore all 5 synthetic Indian startups, cap tables, round/waterfall models, and secretarial drafts immediately without signing in. Signing in here attributes audit-chain entries to your verified operator identity and lets you test MFA enrollment and global session revocation.
      </NoticeBanner>

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.tone === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.tone === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
          {feedback.msg}
        </div>
      )}

      {loading ? (
        <Card className="p-8 text-center text-xs text-zinc-500">Checking session status…</Card>
      ) : user ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold tracking-tight">{user.name}</h2>
                <p className="text-xs text-zinc-500">{user.email}</p>
              </div>
              <Badge tone="emerald">Authenticated · v{user.sessionVersion}</Badge>
            </div>

            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500">Assigned Role</span>
                <span className="font-semibold uppercase">{user.role}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">RFC 6238 TOTP MFA</span>
                <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                  {user.mfaEnabled ? "Enabled & Encrypted" : "Not Enrolled"}
                </Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Session Cookie</span>
                <span className="font-mono text-[11px]">HMAC-SHA256 · HttpOnly</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" disabled={busy} onClick={handleLogout}>
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
              <Button variant="danger" size="sm" disabled={busy} onClick={revokeAll}>
                <ShieldAlert className="h-3.5 w-3.5" />
                Revoke All Sessions Globally
              </Button>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#0071e3]" />
                RFC 6238 TOTP Multi-Factor Auth
              </h2>
              <Badge tone={user.mfaEnabled ? "emerald" : "neutral"}>160-bit Base32</Badge>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Your TOTP secret is envelope-encrypted at rest using AES-256-GCM with per-scope HKDF-SHA256 key derivation and AAD bound to your user ID.
            </p>

            {!enrollData ? (
              <Button onClick={startMfaEnroll} disabled={busy}>
                <KeyRound className="h-3.5 w-3.5" />
                {user.mfaEnabled ? "Rotate TOTP Secret" : "Enroll Authenticator App (TOTP)"}
              </Button>
            ) : (
              <form onSubmit={confirmMfa} className="space-y-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase text-zinc-500">Base32 Secret Key</p>
                  <p className="font-mono text-xs break-all bg-white dark:bg-zinc-950 rounded-lg px-3 py-2 border border-zinc-200 dark:border-zinc-800">
                    {enrollData.secret}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase text-zinc-500">otpauth:// Provisioning URI</p>
                  <p className="font-mono text-[10px] break-all text-zinc-500">{enrollData.otpauthUri}</p>
                </div>
                <Field label="Enter 6-Digit Code to Confirm Enrollment">
                  <Input
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="123456"
                  />
                </Field>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verify &amp; Activate MFA
                  </Button>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setEnrollData(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-7 p-6 space-y-5">
            <div className="inline-flex rounded-full bg-zinc-100 dark:bg-zinc-900 p-1 border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setTab("login")}
                className={`rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer ${
                  tab === "login" ? "bg-white dark:bg-zinc-800 shadow-xs" : "text-zinc-500"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab("register")}
                className={`rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer ${
                  tab === "register" ? "bg-white dark:bg-zinc-800 shadow-xs" : "text-zinc-500"
                }`}
              >
                Register Operator
              </button>
            </div>

            {tab === "login" ? (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <Field label="Operator Email" hint="Seeded synthetic demo account pre-filled for testing">
                  <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <Field label="Password">
                  <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                {(mfaPrompted || totpCode) && (
                  <Field label="6-Digit Authenticator Code (TOTP)">
                    <Input
                      inputMode="numeric"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="000000"
                    />
                  </Field>
                )}
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Verifying scrypt Hash…" : "Sign In Securely"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <Field label="Full Name">
                  <Input required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="e.g. CA Rohan Sharma (synthetic)" />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Email">
                    <Input type="email" required value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="operator@example.demo" />
                  </Field>
                  <Field label="Workspace Role">
                    <Select value={regRole} onChange={(e) => setRegRole(e.target.value)}>
                      <option value="ca_cs">CA / CS Practice</option>
                      <option value="founder">Startup Founder</option>
                      <option value="investor">Investor</option>
                      <option value="auditor">Auditor</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Strong Password" hint="Min 10 chars, uppercase, lowercase, and digit">
                  <Input type="password" required value={regPassword} onChange={(e) => setRegPassword(e.target.value)} />
                </Field>
                <Button type="submit" disabled={busy} className="w-full">
                  <UserPlus className="h-3.5 w-3.5" />
                  {busy ? "Creating Account…" : "Create Hardened Operator Account"}
                </Button>
              </form>
            )}
          </Card>

          <Card className="lg:col-span-5 p-6 space-y-3 text-xs">
            <h3 className="text-sm font-semibold tracking-tight">Defense-in-Depth Auth Guarantees</h3>
            <ul className="space-y-2 text-zinc-600 dark:text-zinc-300 list-disc pl-4 leading-relaxed">
              <li>
                <strong>Salted scrypt KDF</strong>: 128-bit random salt per user with <code className="font-mono">timingSafeEqual</code>.
              </li>
              <li>
                <strong>Anti-Enumeration</strong>: Unknown emails execute constant-work dummy scrypt so response timings stay uniform.
              </li>
              <li>
                <strong>Progressive Brute-Force Lockout</strong>: Exponential backoff (30s → 60s → 120s → up to 15m) after 5 failed attempts with <code className="font-mono">Retry-After</code>.
              </li>
              <li>
                <strong>Instant Global Revocation</strong>: Incrementing <code className="font-mono">sessionVersion</code> immediately invalidates every active token across devices.
              </li>
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
