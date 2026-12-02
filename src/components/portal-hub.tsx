"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as RadixTabs from "@radix-ui/react-tabs";
import { toast } from "sonner";
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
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
} from "lucide-react";
import { DRAFT_STATUS_META, type DraftStatus } from "@/lib/drafts";
import { ROLE_META, type DataRoomRole } from "@/lib/dataroom";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";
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

function cleanOrgName(raw?: string | null): string {
  if (!raw || raw.includes("Synthetic") || raw.includes("Mehta & Kulkarni")) {
    return "ML Dynamic Solutions Private Limited";
  }
  return raw;
}

export function PortalHub({ initial }: { initial: PortalHubInitialData }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState(false);

  const [name, setName] = useState("");
  const [role, setRole] = useState<"ca_cs" | "founder">("founder");
  const [firmName, setFirmName] = useState("ML Dynamic Solutions Private Limited");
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
        setRole(json.user.role === "ca_cs" ? "ca_cs" : "founder");
        setFirmName(cleanOrgName(json.user.firmName));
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
          setRole(json.user.role === "ca_cs" ? "ca_cs" : "founder");
          setFirmName(cleanOrgName(json.user.firmName));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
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
      toast.success("Workspace profile saved and logged to the SHA-256 audit chain.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Profile update failed");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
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
      toast.success(json.message ?? "Password updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password update failed");
    } finally {
      setSavingPassword(false);
    }
  };

  const startMfaEnroll = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa/enroll", { method: "POST" });
      const json = (await res.json()) as { secret?: string; otpauthUri?: string; error?: string };
      if (!res.ok || !json.secret) throw new Error(json.error ?? "Failed to start MFA enrollment");
      setEnrollData({ secret: json.secret, otpauthUri: json.otpauthUri ?? "" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "MFA enrollment failed");
    } finally {
      setBusy(false);
    }
  };

  const confirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: verifyCode }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Invalid authenticator code");
      setEnrollData(null);
      setVerifyCode("");
      await syncMe();
      toast.success("Two-factor authentication (TOTP) activated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "MFA verification failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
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
      toast.success("Two-factor authentication disabled.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to disable MFA");
    } finally {
      setBusy(false);
    }
  };

  const revokeAllSessions = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/revoke-all", { method: "POST" });
      const json = (await res.json()) as { sessionVersion?: number; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to revoke sessions");
      setUser(null);
      notifyAuthChanged();
      toast.success(`All active sessions revoked (v${json.sessionVersion}).`);
      router.push("/auth");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Revocation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    notifyAuthChanged();
    toast.success("Signed out.");
    router.push("/");
    router.refresh();
    setBusy(false);
  };

  const revokeDataRoomLink = async (id: string) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      if (!res.ok) throw new Error("Failed to revoke data-room link");
      setLinks((prev) => prev.filter((l) => l.id !== id));
      toast.success("External share link revoked immediately.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Revoke failed");
    } finally {
      setRevokingId(null);
    }
  };

  const providerLabel = (p?: string) => (p?.startsWith("google") ? "Google OAuth 2.0" : "Email & Password");
  const isOAuthUser = Boolean(user?.authProvider?.startsWith("google"));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-black/[0.06] dark:border-white/[0.08] pb-6">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
            ACCOUNT &amp; SECURITY SETTINGS
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#09090b] dark:text-[#fafafa]">
            {user ? user.name : "Account Settings"}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {user
              ? `${cleanOrgName(user.firmName)} · ${user.email}`
              : "Manage workspace identity, TOTP two-factor authentication, session security, and external data-room permissions."}
          </p>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{user.role === "ca_cs" ? "CA / CS Counsel" : "Founder / Director"}</Badge>
            <Badge tone="emerald">{providerLabel(user.authProvider)}</Badge>
            <Button variant="secondary" size="sm" disabled={busy} onClick={handleSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <Card className="p-10 text-center text-xs text-zinc-500">Loading account settings…</Card>
      ) : !user ? (
        <Card className="max-w-lg mx-auto p-8 text-center space-y-5">
          <div className="mx-auto h-11 w-11 rounded-xl bg-zinc-100 dark:bg-white/10 text-[#09090b] dark:text-white flex items-center justify-center">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight text-[#09090b] dark:text-[#fafafa]">
              Sign in to manage your account
            </h2>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Authenticate with Google or your workspace email and password to configure 2FA and organization settings.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            {googleConfigured && (
              <a
                href="/api/auth/google?returnTo=/portal"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-[#09090b] px-4 py-2.5 text-sm font-medium transition"
              >
                <GoogleLogo className="h-4 w-4" />
                Continue with Google
              </a>
            )}
            <Link
              href="/auth?next=/portal"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#09090b] text-white hover:bg-zinc-800 px-4 py-2.5 text-sm font-medium transition"
            >
              Sign in with Email
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-5">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                Two-Factor Auth (TOTP)
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                  {user.mfaEnabled ? "Active · RFC 6238" : "Not Enrolled"}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-zinc-500">AES-256-GCM encrypted authenticator secret</p>
            </Card>

            <Card className="p-5">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                SHA-256 Audit Chain
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Badge tone={initial.auditSummary.valid ? "emerald" : "rose"}>
                  {initial.auditSummary.valid ? "Verified" : "Alert"} · {initial.auditSummary.totalEntries} entries
                </Badge>
              </div>
              <p className="mt-2 font-mono text-[11px] text-zinc-500 truncate">
                Head: {initial.auditSummary.headHash.slice(0, 18)}…
              </p>
            </Card>

            <Card className="p-5">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                Active Share Links &amp; Sessions
              </p>
              <p className="mt-1.5 font-num text-2xl font-semibold text-[#09090b] dark:text-[#fafafa]">
                {links.length} links · v{user.sessionVersion}
              </p>
              <p className="mt-1 text-xs text-zinc-500">Instant revocation across devices &amp; data rooms</p>
            </Card>
          </div>

          <RadixTabs.Root defaultValue="profile" className="space-y-6">
            <RadixTabs.List className="flex items-center gap-1 overflow-x-auto border-b border-black/[0.08] dark:border-white/[0.08]">
              {[
                { id: "profile", label: "Profile & Organization", icon: UserCog },
                { id: "security", label: "Security, Password & 2FA", icon: ShieldCheck },
                { id: "governance", label: `Data-Room Links & Reviews (${links.length})`, icon: FolderLock },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <RadixTabs.Trigger
                    key={t.id}
                    value={t.id}
                    className="relative flex items-center gap-2 px-4 py-3 text-[13px] font-medium whitespace-nowrap text-zinc-500 cursor-pointer hover:text-[#09090b] dark:hover:text-[#fafafa] data-[state=active]:text-[#09090b] dark:data-[state=active]:text-white data-[state=active]:after:content-[''] data-[state=active]:after:absolute data-[state=active]:after:bottom-0 data-[state=active]:after:inset-x-2 data-[state=active]:after:h-[2px] data-[state=active]:after:bg-[#09090b] dark:data-[state=active]:after:bg-white focus-visible:outline-none"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </RadixTabs.Trigger>
                );
              })}
            </RadixTabs.List>

            {/* Tab 1: Profile & Organization */}
            <RadixTabs.Content value="profile" className="focus:outline-none">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <Card className="lg:col-span-7 p-6 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-[#09090b] dark:text-[#fafafa]">
                        Workspace Identity &amp; Role
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Used on signed board resolutions, document seals, and SHA-256 audit attribution.
                      </p>
                    </div>
                    <Badge tone="neutral">{providerLabel(user.authProvider)}</Badge>
                  </div>

                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <Field label="Verified Work Email">
                      <Input value={user.email} disabled className="opacity-70" />
                    </Field>
                    <Field label="Full Legal Name">
                      <Input required value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                    <Field label="Workspace Role">
                      <Select value={role} onChange={(e) => setRole(e.target.value as "ca_cs" | "founder")}>
                        <option value="founder">Founder / Managing Director</option>
                        <option value="ca_cs">CA / CS / Legal Counsel</option>
                      </Select>
                    </Field>
                    <Field label="Primary Organization / Holding Entity">
                      <Input required value={firmName} onChange={(e) => setFirmName(e.target.value)} />
                    </Field>
                    <Button type="submit" disabled={savingProfile}>
                      <Save className="h-3.5 w-3.5" />
                      {savingProfile ? "Saving…" : "Save Changes"}
                    </Button>
                  </form>
                </Card>

                <Card className="lg:col-span-5 p-6 space-y-4">
                  <h3 className="text-sm font-semibold tracking-tight">Connected Entities</h3>
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#09090b] dark:text-[#fafafa]">
                          ML Dynamic Solutions Private Limited
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5">IN · mldynamic.com · INR</p>
                      </div>
                      <Badge tone="emerald">Active</Badge>
                    </div>
                    <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-3.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#09090b] dark:text-[#fafafa]">Vidyuth Labs, Inc.</p>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5">US · vidyuthlabs.com · USD</p>
                      </div>
                      <Badge tone="emerald">Active</Badge>
                    </div>
                  </div>
                  <div className="pt-1 flex gap-2">
                    <Link
                      href="/letterhead"
                      className="flex-1 text-center rounded-xl border border-black/[0.1] dark:border-white/[0.1] px-3 py-2 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition"
                    >
                      Configure Letterheads
                    </Link>
                    <Link
                      href="/dashboard"
                      className="flex-1 text-center rounded-xl bg-[#09090b] text-white dark:bg-white dark:text-[#09090b] px-3 py-2 text-xs font-medium hover:opacity-90 transition"
                    >
                      Open Overview
                    </Link>
                  </div>
                </Card>
              </div>
            </RadixTabs.Content>

            {/* Tab 2: Security, Password & MFA */}
            <RadixTabs.Content value="security" className="space-y-6 focus:outline-none">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-[#09090b] dark:text-[#fafafa] flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-zinc-600" />
                      Authenticator App (TOTP 2FA)
                    </h2>
                    <Badge tone={user.mfaEnabled ? "emerald" : "amber"}>
                      {user.mfaEnabled ? "Enabled" : "Not Enrolled"}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    Protect workspace logins and boardroom signatures with an RFC 6238 authenticator app (1Password, Google Authenticator, Authy). Secrets are encrypted at rest with AES-256-GCM.
                  </p>

                  {!enrollData ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={startMfaEnroll} disabled={busy}>
                        <KeyRound className="h-3.5 w-3.5" />
                        {user.mfaEnabled ? "Rotate Authenticator Secret" : "Enable 2FA"}
                      </Button>
                      {user.mfaEnabled && (
                        <Button size="sm" variant="secondary" onClick={() => setShowDisableForm((s) => !s)}>
                          Disable 2FA
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={confirmMfa}
                      className="space-y-3 rounded-xl bg-zinc-50 dark:bg-[#141418] border border-black/[0.07] dark:border-white/[0.08] p-4"
                    >
                      <div className="space-y-1">
                        <p className="font-mono text-[10.5px] font-semibold uppercase text-zinc-500">Setup Key (Base32)</p>
                        <p className="font-mono text-xs break-all bg-white dark:bg-[#0c0c0f] rounded-lg px-3 py-2 border border-black/[0.07] dark:border-white/[0.08]">
                          {enrollData.secret}
                        </p>
                      </div>
                      <Field label="Enter 6-Digit Authenticator Code">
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
                      className="space-y-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/60 p-4"
                    >
                      <Field label="Confirm current 6-digit TOTP code to disable 2FA">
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
                        Confirm Disable 2FA
                      </Button>
                    </form>
                  )}
                </Card>

                <Card className="p-6 space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#09090b] dark:text-[#fafafa] flex items-center gap-2">
                      <LockKeyhole className="h-4 w-4 text-zinc-600" />
                      {isOAuthUser ? "Set Backup Password" : "Change Password"}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {isOAuthUser
                        ? "Add a scrypt-hashed password to sign in directly via email in addition to Google OAuth."
                        : "Hashed with a unique 128-bit salt and scrypt (N=16384, r=8, p=1)."}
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
                    <Field label="New Password" hint="Minimum 10 characters with uppercase, lowercase, and digit">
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
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#09090b] cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </Field>
                    <Button type="submit" disabled={savingPassword}>
                      {savingPassword ? "Updating…" : isOAuthUser ? "Save Backup Password" : "Update Password"}
                    </Button>
                  </form>
                </Card>
              </div>

              <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold tracking-tight">Global Session Revocation</h3>
                  <p className="text-xs text-zinc-500">
                    Signed <code className="font-mono">HttpOnly SameSite=Lax</code> session cookie (version{" "}
                    <code className="font-mono">v{user.sessionVersion}</code>). Incrementing session version signs out every browser immediately.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button variant="secondary" size="sm" disabled={busy} onClick={handleSignOut}>
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out this device
                  </Button>
                  <Button variant="danger" size="sm" disabled={busy} onClick={revokeAllSessions}>
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Revoke all sessions
                  </Button>
                </div>
              </Card>
            </RadixTabs.Content>

            {/* Tab 3: External Data-Room Links & Secretarial Reviews */}
            <RadixTabs.Content value="governance" className="space-y-6 focus:outline-none">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FolderLock className="h-4 w-4 text-zinc-600" />
                      External Watermarked Data-Room Links ({links.length})
                    </h3>
                    <Badge tone="emerald">1-Click Revoke</Badge>
                  </div>
                  {links.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">No active external investor or auditor share links.</p>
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
                              <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                                Expires {new Date(l.expiresAt).toLocaleDateString("en-IN")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Link
                                href={`/share/${l.token}`}
                                aria-label="Preview watermarked link"
                                className="rounded-lg border border-black/[0.1] dark:border-white/[0.1] p-1.5 text-zinc-600 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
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

                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                      <FileText className="h-4 w-4 text-zinc-600" />
                      Secretarial Review Queue ({initial.pendingDrafts.length})
                    </h3>
                    <Badge tone="amber">Counsel Review</Badge>
                  </div>
                  {initial.pendingDrafts.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">No pending secretarial drafts awaiting counsel review.</p>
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
                              <p className="text-[11px] text-zinc-500 truncate mt-0.5">{d.type.toUpperCase()}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                              <Link
                                href={`/startups/${d.startupSlug}?tab=drafts`}
                                className="text-xs font-medium text-[#09090b] dark:text-white hover:underline"
                              >
                                Open →
                              </Link>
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
                  <Card className="p-5 flex items-center justify-between gap-4 hover:border-zinc-400 transition">
                    <div className="flex items-center gap-3.5">
                      <div className="h-9 w-9 rounded-lg bg-zinc-100 dark:bg-white/10 text-[#09090b] dark:text-white flex items-center justify-center">
                        <FileCheck2 className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">Statutory &amp; Privacy Compliance Center</p>
                        <p className="text-xs text-zinc-500">Companies Act 2013, FEMA, DPDP 2023 &amp; Delaware DGCL</p>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-[#09090b] transition" />
                  </Card>
                </Link>

                <Link href="/audit" className="block group">
                  <Card className="p-5 flex items-center justify-between gap-4 hover:border-zinc-400 transition">
                    <div className="flex items-center gap-3.5">
                      <div className="h-9 w-9 rounded-lg bg-zinc-100 dark:bg-white/10 text-[#09090b] dark:text-white flex items-center justify-center">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">SHA-256 Corporate Audit Ledger</p>
                        <p className="text-xs text-zinc-500">
                          {initial.auditSummary.totalEntries} hash-chained entries · Tamper-evident verification
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-zinc-400 group-hover:text-[#09090b] transition" />
                  </Card>
                </Link>
              </div>
            </RadixTabs.Content>
          </RadixTabs.Root>
        </>
      )}
    </div>
  );
}
