"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as RadixTabs from "@radix-ui/react-tabs";
import {
  ArrowRight,
  ArrowUpRight,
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

  const [name, setName] = useState("");
  const [role, setRole] = useState<"ca_cs" | "founder">("ca_cs");
  const [firmName, setFirmName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [enrollData, setEnrollData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);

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
      setFeedback({ tone: "ok", msg: json.message ?? "Password updated securely." });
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
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e] dark:text-[#14b8a6]">
            Account &amp; Practice Management Hub
          </p>
          <h1 className="font-editorial text-4xl sm:text-[44px] leading-[1.05] text-[#141413] dark:text-[#f5f4f0]">
            {user ? `Welcome, ${user.name}` : "My Portal"}
          </h1>
          <p className="text-sm text-[#52514c] dark:text-[#98a1ab]">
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
        <Card className="p-12 text-center text-xs text-[#787670]">Loading portal…</Card>
      ) : !user ? (
        <Card className="max-w-2xl mx-auto p-8 text-center space-y-5">
          <div className="mx-auto h-12 w-12 rounded-xl bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf] flex items-center justify-center">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-editorial text-3xl text-[#141413] dark:text-[#f5f4f0]">Sign in to access your portal</h2>
            <p className="text-xs text-[#787670] max-w-md mx-auto leading-relaxed">
              Sign up instantly with Google, jump in with 1-Click Demo Login, or use email &amp; password on the sign-in screen.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            {googleConfigured ? (
              <a
                href="/api/auth/google?returnTo=/portal"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] px-4 py-2.5 text-sm font-medium shadow-xs transition"
              >
                <GoogleLogo className="h-4 w-4" />
                Continue with Google
              </a>
            ) : (
              <Button onClick={quickGoogleLogin} disabled={busy}>
                <GoogleLogo className="h-4 w-4" />
                Continue with Google (Sandbox)
              </Button>
            )}
            <Button variant="secondary" onClick={quickDemoLogin} disabled={busy}>
              <Zap className="h-3.5 w-3.5" />
              1-Click Demo Login
            </Button>
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-4 py-2.5 text-sm font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05] transition"
            >
              More Options
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Managed Entities</p>
              <p className="mt-2 font-num text-3xl font-semibold">{initial.startups.length}</p>
              <p className="mt-1.5 text-xs text-[#787670]">Cap table, round &amp; waterfall</p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Pending Draft Reviews</p>
              <p className="mt-2 font-num text-3xl font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                {initial.pendingDrafts.length}
              </p>
              <p className="mt-1.5 text-xs text-[#787670]">Mandatory CA/CS human review</p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Active Data-Room Links</p>
              <p className="mt-2 font-num text-3xl font-semibold">{links.length}</p>
              <p className="mt-1.5 text-xs text-[#787670]">Instant 1-click revocation</p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Security Posture</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Badge tone={initial.auditSummary.valid ? "emerald" : "rose"}>
                  Chain {initial.auditSummary.valid ? "Verified" : "Alert"} ({initial.auditSummary.totalEntries})
                </Badge>
                <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>MFA {user.mfaEnabled ? "Active" : "Off"}</Badge>
              </div>
              <p className="mt-1.5 text-[11px] font-num text-[#787670]">Session v{user.sessionVersion}</p>
            </Card>
          </div>

          <NoticeBanner tone="amber" title="Synthetic Demo Governance Portal — Mandatory Qualified CA/CS Human Review">
            All startup cap tables, CIN placeholders, secretarial drafts (PAS-3, MGT-14, SH-7, SH-4), and data-room links are synthetic demo data. No legal advice is provided and no MCA21/RBI filings are executed.
          </NoticeBanner>

          <RadixTabs.Root defaultValue="practice" className="space-y-6">
            <RadixTabs.List className="flex items-center gap-1 overflow-x-auto border-b border-black/[0.08] dark:border-white/[0.08]">
              {[
                { id: "practice", label: `Practice & Startups (${initial.startups.length})`, icon: Building2 },
                { id: "profile", label: "Profile & Persona", icon: UserCog },
                { id: "security", label: "Security, Password & MFA", icon: ShieldCheck },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <RadixTabs.Trigger
                    key={t.id}
                    value={t.id}
                    className="relative flex items-center gap-2 px-4 py-3 text-[13px] font-medium whitespace-nowrap text-[#787670] dark:text-[#8c96a2] cursor-pointer hover:text-[#141413] dark:hover:text-[#f5f4f0] data-[state=active]:text-[#0f766e] dark:data-[state=active]:text-[#2dd4bf] data-[state=active]:after:content-[''] data-[state=active]:after:absolute data-[state=active]:after:bottom-0 data-[state=active]:after:inset-x-2 data-[state=active]:after:h-[2px] data-[state=active]:after:rounded-full data-[state=active]:after:bg-[#0f766e] dark:data-[state=active]:after:bg-[#14b8a6] focus-visible:outline-none"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </RadixTabs.Trigger>
                );
              })}
            </RadixTabs.List>

            {/* Tab 1: Practice & Startups */}
            <RadixTabs.Content value="practice" className="space-y-6 focus:outline-none">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {initial.startups.map((st) => (
                  <Card key={st.id} className="p-6 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/startups/${st.slug}`}
                          className="font-editorial text-xl leading-tight hover:text-[#0f766e] dark:hover:text-[#2dd4bf]"
                        >
                          {st.name}
                        </Link>
                        <Badge tone="blue">{st.stage}</Badge>
                      </div>
                      <p className="text-[11px] font-num text-[#787670]">{st.cin}</p>
                      <div className="flex items-center justify-between text-xs text-[#52514c] dark:text-[#a8b0ba] font-num pt-1">
                        <span>Val {fmtInrCompact(st.latestValuationInr)}</span>
                        <span>Founders {fmtPct(st.founderPct, 1)}</span>
                      </div>
                      <p className="text-[11px] text-[#787670]">
                        {st.pendingDrafts} open draft(s) · {st.activeLinks} active link(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.07]">
                      <Link
                        href={`/startups/${st.slug}`}
                        className="flex-1 text-center rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition"
                      >
                        Cap Table
                      </Link>
                      <Link
                        href={`/founder/${st.slug}`}
                        className="flex-1 text-center rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05] transition"
                      >
                        Founder
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
                      Pending Secretarial Drafts ({initial.pendingDrafts.length})
                    </h3>
                    <Badge tone="amber">Human Review</Badge>
                  </div>
                  {initial.pendingDrafts.length === 0 ? (
                    <p className="text-xs text-[#787670] py-4">All drafts have been reviewed by a qualified professional.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {initial.pendingDrafts.map((d) => {
                        const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                        return (
                          <div
                            key={d.id}
                            className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{d.title}</p>
                              <p className="text-[11px] text-[#787670] truncate">{d.startupName}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                              <Link
                                href={`/startups/${d.startupSlug}?tab=drafts`}
                                className="text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline"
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

                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FolderLock className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
                      Active Data-Room Links ({links.length})
                    </h3>
                    <Badge tone="emerald">1-Click Revoke</Badge>
                  </div>
                  {links.length === 0 ? (
                    <p className="text-xs text-[#787670] py-4">No active external share links across managed startups.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {links.map((l) => {
                        const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
                        return (
                          <div
                            key={l.id}
                            className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold truncate">{l.recipientLabel}</p>
                                <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                              </div>
                              <p className="text-[11px] text-[#787670] truncate">
                                {l.startupName} · Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Link
                                href={`/share/${l.token}`}
                                aria-label="Preview watermarked link"
                                className="rounded-lg border border-black/[0.1] dark:border-white/[0.1] p-1.5 text-[#52514c] dark:text-[#a8b0ba] hover:bg-[#f2f0eb] dark:hover:bg-white/[0.06]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                              <Button variant="danger" size="sm" disabled={revokingId === l.id} onClick={() => revokeDataRoomLink(l.id)}>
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Link href="/compliance" className="block group">
                  <Card className="p-6 flex items-center justify-between gap-4 hover:border-[#0f766e] dark:hover:border-[#14b8a6] transition">
                    <div className="flex items-center gap-3.5">
                      <div className="h-10 w-10 rounded-xl bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf] flex items-center justify-center">
                        <FileCheck2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">India Compliance &amp; DPDP Center</p>
                        <p className="text-xs text-[#787670]">Companies Act 2013, FEMA, DPDP 2023 &amp; readiness pack</p>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-[#8c8a84] group-hover:text-[#0f766e] transition" />
                  </Card>
                </Link>
                <Link href="/audit" className="block group">
                  <Card className="p-6 flex items-center justify-between gap-4 hover:border-[#0f766e] dark:hover:border-[#14b8a6] transition">
                    <div className="flex items-center gap-3.5">
                      <div className="h-10 w-10 rounded-xl bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf] flex items-center justify-center">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">SHA-256 Corporate Audit Ledger</p>
                        <p className="text-xs text-[#787670]">
                          {initial.auditSummary.totalEntries} linked entries · Cryptographic verification
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-[#8c8a84] group-hover:text-[#0f766e] transition" />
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
                      <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">Profile &amp; Workspace Persona</h2>
                      <p className="text-xs text-[#787670] mt-0.5">
                        Your name and persona attribute SHA-256 audit entries and personalize navigation.
                      </p>
                    </div>
                    <Badge tone="blue">{providerLabel(user.authProvider)}</Badge>
                  </div>

                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <Field label="Verified Account Email">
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
                      <img src={user.avatarUrl} alt={user.name} className="h-12 w-12 rounded-xl object-cover border border-black/10 dark:border-white/10" />
                    ) : (
                      <div className="h-12 w-12 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] flex items-center justify-center text-sm font-semibold">
                        {user.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{user.name}</p>
                      <p className="text-xs text-[#787670] truncate">{user.email}</p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#787670]">Auth Provider</span>
                      <span className="font-medium">{providerLabel(user.authProvider)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#787670]">Persona</span>
                      <span className="font-medium">{user.role === "ca_cs" ? "CA/CS Practice" : "Startup Founder"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#787670]">Session Version</span>
                      <span className="font-num">v{user.sessionVersion}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href="/"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3 py-2 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05]"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      CA/CS Firm
                    </Link>
                    <Link
                      href="/founder/kaveri-agritech"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3 py-2 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.05]"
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
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
                      RFC 6238 TOTP MFA
                    </h2>
                    <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                      {user.mfaEnabled ? "Enabled" : "Not Enrolled"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#787670] leading-relaxed">
                    160-bit Base32 TOTP secret encrypted via AES-256-GCM with per-scope HKDF-SHA256 key derivation and AAD bound to your user ID.
                  </p>

                  {!enrollData ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={startMfaEnroll} disabled={busy}>
                        <KeyRound className="h-3.5 w-3.5" />
                        {user.mfaEnabled ? "Rotate TOTP Secret" : "Enroll Authenticator App"}
                      </Button>
                      {user.mfaEnabled && (
                        <Button size="sm" variant="secondary" onClick={() => setShowDisableForm((s) => !s)}>
                          Disable MFA
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={confirmMfa}
                      className="space-y-3 rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.07] dark:border-white/[0.08] p-4"
                    >
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase text-[#787670]">Base32 Secret Key</p>
                        <p className="font-num text-xs break-all bg-white dark:bg-[#141820] rounded-lg px-3 py-2 border border-black/[0.07] dark:border-white/[0.08]">
                          {enrollData.secret}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase text-[#787670]">otpauth:// URI</p>
                        <p className="font-num text-[10px] break-all text-[#787670]">{enrollData.otpauthUri}</p>
                      </div>
                      <Field label="Enter 6-Digit Code to Activate">
                        <Input required inputMode="numeric" maxLength={6} value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} placeholder="123456" />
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
                      className="space-y-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/60 p-4"
                    >
                      <Field label="Confirm current 6-digit TOTP code to disable MFA">
                        <Input required inputMode="numeric" maxLength={6} value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder="123456" />
                      </Field>
                      <Button type="submit" variant="danger" size="sm" disabled={busy}>
                        Confirm Disable MFA
                      </Button>
                    </form>
                  )}
                </Card>

                <Card className="p-6 space-y-4">
                  <div>
                    <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
                      <LockKeyhole className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
                      {isOAuthUser ? "Set Backup Password" : "Change Password"}
                    </h2>
                    <p className="text-xs text-[#787670] mt-0.5">
                      {isOAuthUser
                        ? "Configure a salted scrypt backup password so you can sign in via Google or email/password."
                        : "Protected with unique 128-bit salt and scrypt (N=16384, r=8, p=1)."}
                    </p>
                  </div>

                  <form onSubmit={handleSavePassword} className="space-y-3.5">
                    {!isOAuthUser && (
                      <Field label="Current Password">
                        <Input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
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
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c8a84] hover:text-[#141413] cursor-pointer"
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

              <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold tracking-tight">Active Sessions &amp; Global Revocation</h3>
                  <p className="text-xs text-[#787670]">
                    Signed <code className="font-mono">HMAC-SHA256 HttpOnly SameSite=Lax</code> cookie · Current version{" "}
                    <code className="font-mono">v{user.sessionVersion}</code>. Revoking invalidates all devices immediately.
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
