"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff } from "lucide-react";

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

interface AuthProps {
  initialMode?: "login" | "register";
  nextDest?: string;
  initialError?: string | null;
  googleConfigured?: boolean;
}

export function AuthSecurityConsole({
  initialMode = "login",
  nextDest = "/dashboard",
  initialError = null,
  googleConfigured = true,
}: AuthProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">(initialMode);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [mfaPrompted, setMfaPrompted] = useState(false);

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regRole, setRegRole] = useState<"founder" | "ca_cs">("founder");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, totpCode: totpCode || undefined }),
      });
      const json = (await res.json()) as { error?: string; mfaRequired?: boolean };
      if (!res.ok) {
        if (json.mfaRequired) setMfaPrompted(true);
        throw new Error(json.error ?? "Invalid email or password.");
      }
      notifyAuthChanged();
      router.push(nextDest);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          role: regRole,
          password: regPassword,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not create account.");
      notifyAuthChanged();
      router.push(nextDest);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#09090b] text-[#09090b] dark:text-[#fafafa] flex flex-col justify-between px-4 py-8">
      {/* Top Back Bar */}
      <div className="mx-auto w-full max-w-md flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Home</span>
        </Link>
        <Link
          href="/pricing"
          className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition"
        >
          Pricing
        </Link>
      </div>

      {/* Centered Clerk / Linear Style Auth Card */}
      <div className="mx-auto w-full max-w-[400px] my-8">
        <div className="flex flex-col items-center text-center mb-6">
          <Link href="/" className="h-10 w-10 rounded-xl overflow-hidden shadow-xs mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.svg" alt="SutraLedger" className="h-10 w-10 object-cover" />
          </Link>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
            {mode === "login" ? "Sign in to SutraLedger" : "Create your workspace"}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            {mode === "login"
              ? "Welcome back. Continue with Google or your work email."
              : "Manage India & US entities, cap tables, HR, legal, and finance."}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200/90 dark:border-white/10 p-6 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-4">
          {errorMsg && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {googleConfigured && (
            <>
              <a
                href={`/api/auth/google?returnTo=${encodeURIComponent(nextDest)}`}
                className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-4 py-2.5 text-xs font-semibold text-zinc-900 dark:text-white transition shadow-2xs"
              >
                <GoogleLogo className="h-4 w-4" />
                <span>Continue with Google</span>
              </a>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-200 dark:border-white/10" />
                <span className="shrink mx-3 text-[11px] text-zinc-400">or</span>
                <div className="flex-grow border-t border-zinc-200 dark:border-white/10" />
              </div>
            </>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Work email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:border-zinc-900 dark:focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 pl-3 pr-9 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:border-zinc-900 dark:focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {mfaPrompted && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Authenticator code (2FA)
                  </label>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="6-digit code"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-mono"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-60 text-white py-2.5 text-xs font-semibold transition cursor-pointer"
              >
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Full name
                </label>
                <input
                  required
                  autoComplete="name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Aarav Deshmukh"
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Work email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="aarav@company.com"
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Role
                </label>
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value as "founder" | "ca_cs")}
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-white"
                >
                  <option value="founder">Founder / Company Director</option>
                  <option value="ca_cs">CA / CS / Legal Counsel</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showRegPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="10+ chars, upper, lower & number"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 pl-3 pr-9 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((s) => !s)}
                    aria-label={showRegPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showRegPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-60 text-white py-2.5 text-xs font-semibold transition cursor-pointer"
              >
                {busy ? "Creating workspace…" : "Create account"}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-xs text-zinc-500 mt-5">
          {mode === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode("register");
                }}
                className="font-semibold text-zinc-900 dark:text-white hover:underline cursor-pointer"
              >
                Create workspace
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode("login");
                }}
                className="font-semibold text-zinc-900 dark:text-white hover:underline cursor-pointer"
              >
                Sign in
              </button>
            </>
          )}
        </p>
      </div>

      {/* Minimal Legal Footer */}
      <div className="mx-auto w-full max-w-md text-center text-[11px] text-zinc-400">
        <Link href="/terms" className="hover:text-zinc-600">Terms</Link>
        {" · "}
        <Link href="/privacy-policy" className="hover:text-zinc-600">Privacy</Link>
        {" · "}
        <span>ML Dynamic Solutions Pvt Ltd</span>
      </div>
    </div>
  );
}
