"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as RadixTabs from "@radix-ui/react-tabs";
import {
  ArrowRight,
  Ban,
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  FolderLock,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCog,
  UserRound,
  Zap,
} from "lucide-react";
import { DRAFT_STATUS_META, type DraftStatus } from "@/lib/drafts";
import { ROLE_META, type DataRoomRole } from "@/lib/dataroom";
import { fmtInrCompact, fmtPct } from "@/lib/format";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";
import { GoogleLogo, notifyAuthChanged } from "./auth-security-console";

interface PortalUser {
  id: string;
  email: string;
  name: string;
  role: "ca_cs" | "founder";
  authProvider: string;
  avatarUrl: string | null;
  firmName: string;
  mfaEnabled: boolean;
  mfaVerified?: boolean;
  sessionVersion: number;
}

export interface PortalHubInitialData {
  startups: Array<{
    id: string;
    slug: string;
    name: string;
    cin: string;
    stage: string;
    city: string;
    state: string;
    latestValuationInr: number;
    founderPct: number;
    pendingDrafts: number;
    activeLinks: number;
  }>;
  pendingDrafts: Array<{
    id: string;
    title: string;
    type: string;
    status: string;
    reviewer: string | null;
    startupName: string;
    startupSlug: string;
    createdAt: string;
  }>;
  activeLinks: Array<{
    id: string;
    token: string;
    recipientLabel: string;
    role: string;
    expiresAt: string;
    startupName: string;
    startupSlug: string;
  }>;
  auditSummary: {
    valid: boolean;
    totalEntries: number;
    headHash: string;
  };
}

export function PortalHub({ initial }: { initial: PortalHubInitialData }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState(false);

  // Profile form state
  const [name, setName] = useState("");
  const [role, setRole] = useState<"ca_cs" | "founder">("ca_cs");
  const [firmName, setFirmName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // MFA state
  const [enrollData, setEnrollData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);

  // Active links interactive revocation
  const [links, setLinks] = useState(initial.activeLinks);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

  const syncMe = async () => {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as {
        authenticated: boolean;
        googleOAuthConfigured: boolean;
        user: PortalUser | null;
      };
      setGoogleConfigured(Boolean(json.googleOAuthConfigured));
      if (json.authenticated && json.user) {
        setUser(json.user);
        setName(json.user.name);
        setRole(json.user.role === "founder" ? "founder" : "ca_cs");
        setFirmName(json.user.firmName || "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)");
      } else {
        setUser(null);
      }
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              authenticated: boolean;
              googleOAuthConfigured: boolean;
              user: PortalUser | null;
            }>)
          : null,
      )
      .then((json) => {
        if (!active || !json) return;
        setGoogleConfigured(Boolean(json.googleOAuthConfigured));
        if (json.authenticated && json.user) {
          setUser(json.user);
          setName(json.user.name);
          setRole(json.user.role === "founder" ? "founder" : "ca_cs");
          setFirmName(json.user.firmName || "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const quickGoogleLogin = async () => {
    if (googleConfigured) {
      window.location.assign(`${window.location.origin}/api/auth/google?returnTo=/portal`);
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/google/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId: "partner-cacs" }),
      });
      if (!res.ok) throw new Error("Google Sandbox login failed");
      await syncMe();
      notifyAuthChanged();
      setFeedback({ tone: "ok", msg: "Signed in via Google Demo Sandbox." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Login failed" });
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "cs.lead@sutraledger.demo", password: "DemoSecure#2026" }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? "Demo login failed");
      await syncMe();
      notifyAuthChanged();
      setFeedback({ tone: "ok", msg: "Signed in as CS Ananya Kulkarni (Synthetic Demo)." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Demo login failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, role, firmName }),
      });
      const json = (await res.json()) as { ok?: boolean; user?: PortalUser; error?: string };
      if (!res.ok || !json.user) throw new Error(json.error ?? "Failed to save profile");
      setUser(json.user);
      notifyAuthChanged();
      setFeedback({ tone: "ok", msg: "Profile saved and audit-logged to the SHA-256 chain." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Profile update failed" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: currentPassword || undefined, newPassword }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Password update failed");
      setCurrentPassword("");
      setNewPassword("");
      setFeedback({ tone: "ok", msg: json.message ?? "Password updated securely with salted scrypt." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Password update failed" });
    } finally {
      setSavingPassword(false);
    }
  };

  const startMfaEnroll = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/mfa/enroll", { method: "POST" });
      const json = (await res.json()) as { secret?: string; otpauthUri?: string; error?: string };
      if (!res.ok || !json.secret) throw new Error(json.error ?? "Failed to start MFA enrollment");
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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Invalid TOTP code");
      setEnrollData(null);
      setVerifyCode("");
      await syncMe();
      setFeedback({ tone: "ok", msg: "RFC 6238 TOTP MFA activated and encrypted at rest." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "MFA verification failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/mfa/disable", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: disableCode }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not disable MFA");
      setDisableCode("");
      setShowDisableForm(false);
      await syncMe();
      setFeedback({ tone: "ok", msg: "TOTP MFA disabled and logged to the audit chain." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Failed to disable MFA" });
    } finally {
      setBusy(false);
    }
  };

  const revokeAllSessions = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/revoke-all", { method: "POST" });
      const json = (await res.json()) as { sessionVersion?: number; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to revoke sessions");
      setUser(null);
      notifyAuthChanged();
      setFeedback({
        tone: "ok",
        msg: `All active sessions globally revoked (sessionVersion → v${json.sessionVersion}).`,
      });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Revocation failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    notifyAuthChanged();
    router.refresh();
    setFeedback({ tone: "ok", msg: "Signed out cleanly." });
    setBusy(false);
  };

  const revokeDataRoomLink = async (id: string) => {
    setRevokingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      if (!res.ok) throw new Error("Failed to revoke data-room link");
      setLinks((prev) => prev.filter((l) => l.id !== id));
      setFeedback({ tone: "ok", msg: "Data-room share link revoked immediately and recorded in audit chain." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Revoke failed" });
    } finally {
      setRevokingId(null);
    }
  };

  const providerLabel = (p?: string) =>
    p === "google" ? "Google OAuth 2.0" : p === "google-sandbox" ? "Google Demo Sandbox" : "Email & Password";

  const isOAuthUser = user?.authProvider === "google" || user?.authProvider === "google-sandbox";

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0071e3] dark:text-[#2997ff]">
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span>Account &amp; Practice Management Portal</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {user ? `Welcome, ${user.name}` : "SutraLedger Management Portal"}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {user
              ? `${user.firmName} · ${user.email}`
              : "Sign in with Google or 1-Click Demo Login to manage your profile, MFA security, 5 startup clients, secretarial drafts, and data-room links."}
          </p>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={user.role === "ca_cs" ? "violet" : "blue"}>
              {user.role === "ca_cs" ? "CA/CS Practice" : "Startup Founder"}
            </Badge>
            <Badge tone="emerald">{providerLabel(user.authProvider)}</Badge>
            <Button variant="secondary" size="sm" disabled={busy} onClick={handleSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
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
        <Card className="p-12 text-center text-xs text-zinc-500">Loading your portal…</Card>
      ) : !user ? (
        <Card className="max-w-2xl mx-auto p-8 text-center space-y-5">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center">
            <LockKeyhole className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight">Sign in to manage your account &amp; practice portal</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
              Sign up instantly with Google, jump in with 1-Click Demo Login, or use email &amp; password on the sign-in screen.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <Button onClick={quickGoogleLogin} disabled={busy}>
              <GoogleLogo className="h-4 w-4" />
              {googleConfigured ? "Continue with Google" : "Continue with Google (Sandbox)"}
            </Button>
            <Button variant="secondary" onClick={quickDemoLogin} disabled={busy}>
              <Zap className="h-3.5 w-3.5" />
              1-Click Demo Login
            </Button>
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
            >
              More Sign-In Options
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {/* Live Portal KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Managed Synthetic Startups</p>
              <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{initial.startups.length}</p>
              <p className="mt-1 text-xs text-zinc-500">Cap table, round &amp; waterfall models</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Pending CA/CS Draft Reviews</p>
              <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
                {initial.pendingDrafts.length}
              </p>
              <p className="mt-1 text-xs text-zinc-500">Mandatory human review required</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Active Data-Room Links</p>
              <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{links.length}</p>
              <p className="mt-1 text-xs text-zinc-500">1-click instant revocation enabled</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Audit Chain &amp; MFA</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone={initial.auditSummary.valid ? "emerald" : "rose"}>
                  Chain {initial.auditSummary.valid ? "Verified" : "Alert"} ({initial.auditSummary.totalEntries})
                </Badge>
                <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                  MFA {user.mfaEnabled ? "Active" : "Off"}
                </Badge>
              </div>
              <p className="mt-1.5 text-[11px] font-mono text-zinc-500">Session v{user.sessionVersion}</p>
            </Card>
          </div>

          <NoticeBanner tone="amber" title="Synthetic Demo Governance Portal — Mandatory Qualified CA/CS/Legal Human Review">
            All startup cap tables, CIN placeholders, secretarial drafts (PAS-3, MGT-14, SH-7, SH-4), and data-room links are synthetic demo data. No legal advice is given and no MCA21/RBI filings are executed.
          </NoticeBanner>

          {/* Main Portal Tabs */}
          <RadixTabs.Root defaultValue="practice" className="space-y-6">
            <RadixTabs.List className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 p-1 border border-zinc-200/80 dark:border-zinc-800">
              <RadixTabs.Trigger
                value="practice"
                className="flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-400 cursor-pointer data-[state=active]:bg-white dark:data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs"
              >
                <Building2 className="h-3.5 w-3.5" />
                Practice &amp; Startups ({initial.startups.length})
              </RadixTabs.Trigger>
              <RadixTabs.Trigger
                value="profile"
                className="flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-400 cursor-pointer data-[state=active]:bg-white dark:data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs"
              >
                <UserCog className="h-3.5 w-3.5" />
                Profile &amp; Persona
              </RadixTabs.Trigger>
              <RadixTabs.Trigger
                value="security"
                className="flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-400 cursor-pointer data-[state=active]:bg-white dark:data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-950 dark:data-[state=active]:text-white data-[state=active]:shadow-xs"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Security, Password &amp; MFA
              </RadixTabs.Trigger>
            </RadixTabs.List>

            {/* Tab 1: Practice & Startup Management Hub */}
            <RadixTabs.Content value="practice" className="space-y-6 focus:outline-none">
              {/* 5 Startups Quick Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {initial.startups.map((st) => (
                  <Card key={st.id} className="p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/startups/${st.slug}`}
                          className="text-sm font-semibold tracking-tight hover:text-[#0071e3] dark:hover:text-[#2997ff]"
                        >
                          {st.name}
                        </Link>
                        <Badge tone="blue">{st.stage}</Badge>
                      </div>
                      <p className="text-[11px] font-mono text-zinc-500">{st.cin}</p>
                      <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 tabular-nums pt-1">
                        <span>Val: <strong>{fmtInrCompact(st.latestValuationInr)}</strong></span>
                        <span>Founders: <strong>{fmtPct(st.founderPct, 1)}</strong></span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        {st.pendingDrafts} open draft(s) · {st.activeLinks} active link(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70">
                      <Link
                        href={`/startups/${st.slug}`}
                        className="flex-1 text-center rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-3 py-1.5 text-xs font-medium hover:opacity-90 transition"
                      >
                        Cap Table
                      </Link>
                      <Link
                        href={`/founder/${st.slug}`}
                        className="flex-1 text-center rounded-full border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                      >
                        Founder View
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Pending Drafts + Active Data Room Links */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FileText className="h-4 w-4 text-amber-500" />
                      Pending Secretarial Drafts ({initial.pendingDrafts.length})
                    </h3>
                    <Badge tone="amber">Human CA/CS Sign-Off</Badge>
                  </div>
                  {initial.pendingDrafts.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">All drafts have been signed off by a qualified reviewer.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {initial.pendingDrafts.map((d) => {
                        const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                        return (
                          <div
                            key={d.id}
                            className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{d.title}</p>
                              <p className="text-[11px] text-zinc-500 truncate">{d.startupName}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                              <Link
                                href={`/startups/${d.startupSlug}?tab=drafts`}
                                className="text-xs font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline"
                              >
                                Review →
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FolderLock className="h-4 w-4 text-emerald-500" />
                      Active Data-Room Share Links ({links.length})
                    </h3>
                    <Badge tone="emerald">1-Click Revoke</Badge>
                  </div>
                  {links.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">No active external share links across managed startups.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {links.map((l) => {
                        const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
                        return (
                          <div
                            key={l.id}
                            className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold truncate">{l.recipientLabel}</p>
                                <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                              </div>
                              <p className="text-[11px] text-zinc-500 truncate">
                                {l.startupName} · Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Link
                                href={`/share/${l.token}`}
                                aria-label="Preview watermarked link"
                                className="rounded-full border border-zinc-200 dark:border-zinc-800 p-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={revokingId === l.id}
                                onClick={() => revokeDataRoomLink(l.id)}
                              >
                                <Ban className="h-3 w-3" />
                                Revoke
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>

              {/* Quick Governance Links */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Link href="/compliance" className="block group">
                  <Card className="p-5 flex items-center justify-between gap-4 hover:border-[#0071e3] transition">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                        <FileCheck2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">India Compliance &amp; DPDP Center</p>
                        <p className="text-xs text-zinc-500">Companies Act 2013, FEMA, DPDP 2023 &amp; downloadable readiness pack</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-[#0071e3] transition" />
                  </Card>
                </Link>
                <Link href="/audit" className="block group">
                  <Card className="p-5 flex items-center justify-between gap-4 hover:border-[#0071e3] transition">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">SHA-256 Corporate Audit Ledger</p>
                        <p className="text-xs text-zinc-500">
                          {initial.auditSummary.totalEntries} cryptographically linked entries · Verify integrity
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-[#0071e3] transition" />
                  </Card>
                </Link>
              </div>
            </RadixTabs.Content>

            {/* Tab 2: Profile & Persona */}
            <RadixTabs.Content value="profile" className="focus:outline-none">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <Card className="lg:col-span-7 p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold tracking-tight">Profile &amp; Workspace Persona</h2>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Your name and persona appear on SHA-256 audit entries and default workspace navigation.
                      </p>
                    </div>
                    <Badge tone="blue">{providerLabel(user.authProvider)}</Badge>
                  </div>

                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <Field label="Account Email (verified identity)">
                      <Input value={user.email} disabled className="opacity-70" />
                    </Field>
                    <Field label="Full Name">
                      <Input required value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                    <Field label="Workspace Persona">
                      <Select value={role} onChange={(e) => setRole(e.target.value as "ca_cs" | "founder")}>
                        <option value="ca_cs">CA / CS Practice Partner / Reviewer</option>
                        <option value="founder">Startup Founder / Director</option>
                      </Select>
                    </Field>
                    <Field label="Firm / Organization Name">
                      <Input required value={firmName} onChange={(e) => setFirmName(e.target.value)} />
                    </Field>
                    <Button type="submit" disabled={savingProfile}>
                      <Save className="h-3.5 w-3.5" />
                      {savingProfile ? "Saving Profile…" : "Save Profile Changes"}
                    </Button>
                  </form>
                </Card>

                <Card className="lg:col-span-5 p-6 space-y-4">
                  <h3 className="text-sm font-semibold tracking-tight">Identity Summary</h3>
                  <div className="flex items-center gap-3.5">
                    {user.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.avatarUrl} alt={user.name} className="h-12 w-12 rounded-2xl object-cover border border-zinc-200 dark:border-zinc-800" />
                    ) : (
                      <div className="h-12 w-12 rounded-2xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center text-sm font-semibold">
                        {user.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{user.name}</p>
                      <p className="text-xs text-zinc-500 truncate">{user.email}</p>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Auth Provider</span>
                      <span className="font-medium">{providerLabel(user.authProvider)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Persona</span>
                      <span className="font-medium">{user.role === "ca_cs" ? "CA/CS Practice" : "Startup Founder"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Session Version</span>
                      <span className="font-mono">v{user.sessionVersion}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href="/"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      CA/CS Firm
                    </Link>
                    <Link
                      href="/founder/kaveri-agritech"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    >
                      <UserRound className="h-3.5 w-3.5" />
                      Founder View
                    </Link>
                  </div>
                </Card>
              </div>
            </RadixTabs.Content>

            {/* Tab 3: Security, Password & MFA */}
            <RadixTabs.Content value="security" className="space-y-6 focus:outline-none">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* MFA Card */}
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-[#0071e3]" />
                      RFC 6238 TOTP Multi-Factor Auth
                    </h2>
                    <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                      {user.mfaEnabled ? "Enabled" : "Not Enrolled"}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    160-bit Base32 TOTP secret encrypted via AES-256-GCM with per-scope HKDF-SHA256 key derivation and AAD bound to your user ID.
                  </p>

                  {!enrollData ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={startMfaEnroll} disabled={busy}>
                        <KeyRound className="h-3.5 w-3.5" />
                        {user.mfaEnabled ? "Rotate TOTP Secret" : "Enroll Authenticator App"}
                      </Button>
                      {user.mfaEnabled && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setShowDisableForm((s) => !s)}
                        >
                          Disable MFA
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={confirmMfa}
                      className="space-y-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-4"
                    >
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase text-zinc-500">Base32 Secret Key</p>
                        <p className="font-mono text-xs break-all bg-white dark:bg-zinc-950 rounded-lg px-3 py-2 border border-zinc-200 dark:border-zinc-800">
                          {enrollData.secret}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase text-zinc-500">otpauth:// URI</p>
                        <p className="font-mono text-[10px] break-all text-zinc-500">{enrollData.otpauthUri}</p>
                      </div>
                      <Field label="Enter 6-Digit Code to Activate">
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
                          Verify &amp; Activate
                        </Button>
                        <Button type="button" variant="secondary" size="sm" onClick={() => setEnrollData(null)}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}

                  {user.mfaEnabled && showDisableForm && (
                    <form
                      onSubmit={handleDisableMfa}
                      className="space-y-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/60 p-4"
                    >
                      <Field label="Confirm current 6-digit TOTP code to disable MFA">
                        <Input
                          required
                          inputMode="numeric"
                          maxLength={6}
                          value={disableCode}
                          onChange={(e) => setDisableCode(e.target.value)}
                          placeholder="123456"
                        />
                      </Field>
                      <Button type="submit" variant="danger" size="sm" disabled={busy}>
                        Confirm Disable MFA
                      </Button>
                    </form>
                  )}
                </Card>

                {/* Change / Set Backup Password Card */}
                <Card className="p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
                      <LockKeyhole className="h-4 w-4 text-violet-500" />
                      {isOAuthUser ? "Set Backup Password" : "Change Password"}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {isOAuthUser
                        ? "Optionally configure a salted scrypt backup password so you can also sign in with email & password."
                        : "Stored with unique 128-bit random salt and scrypt (N=16384, r=8, p=1)."}
                    </p>
                  </div>

                  <form onSubmit={handleSavePassword} className="space-y-3.5">
                    {!isOAuthUser && (
                      <Field label="Current Password">
                        <Input
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                        />
                      </Field>
                    )}
                    <Field label="New Strong Password" hint="Min 10 chars, uppercase, lowercase, and digit">
                      <div className="relative">
                        <Input
                          type={showNewPassword ? "text" : "password"}
                          required
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((s) => !s)}
                          aria-label={showNewPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </Field>
                    <Button type="submit" disabled={savingPassword}>
                      {savingPassword ? "Updating Password…" : isOAuthUser ? "Set Backup Password" : "Update Password"}
                    </Button>
                  </form>
                </Card>
              </div>

              {/* Session Revocation Card */}
              <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold tracking-tight">Active Sessions &amp; Global Revocation</h3>
                  <p className="text-xs text-zinc-500">
                    Signed <code className="font-mono">HMAC-SHA256 HttpOnly SameSite=Lax</code> cookie · Current version{" "}
                    <code className="font-mono">v{user.sessionVersion}</code>. Revoking increments your version globally across all devices.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button variant="secondary" size="sm" disabled={busy} onClick={handleSignOut}>
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </Button>
                  <Button variant="danger" size="sm" disabled={busy} onClick={revokeAllSessions}>
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Revoke All Sessions
                  </Button>
                </div>
              </Card>
            </RadixTabs.Content>
          </RadixTabs.Root>
        </>
      )}
    </div>
  );
}
