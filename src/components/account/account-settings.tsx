"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Download, KeyRound, LogOut, Monitor, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { Badge, Button, Card, Field, Input, Modal, NoticeBanner } from "@/components/ui/primitives";
import { CalendarFeedCard } from "@/components/security/calendar-feed-card";
import { FormError, PasswordChecklist, PasswordInput, postJson } from "@/components/auth/auth-shell";
import { notifyAuthChanged } from "@/components/auth-security-console";
import { clearAccountLocalData, signOut } from "@/lib/auth-client/session-switch";
import { disablePushOnThisDevice } from "@/lib/pwa/push-client";
import { NotificationSettings } from "@/components/notifications/notification-settings";

export interface AccountUser {
  id: string;
  email: string;
  name: string;
  title: string | null;
  phone: string | null;
  persona: string;
  authProvider: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  recoveryCodesRemaining: number;
  createdAt: string;
}

export interface AccountOrg {
  id: string;
  name: string;
  kind: string;
  role: string;
}

interface SessionRow {
  id: string;
  current: boolean;
  authMethod: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
}

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  professional: "CA / CS professional",
  billing_admin: "Billing admin",
  viewer: "Viewer",
  company_admin: "Company admin",
  founder: "Founder / director",
  investor: "Investor",
  employee: "Employee",
  auditor: "Auditor",
};

function Section({ id, title, description, children }: { id?: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-24 p-6">
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {description && <p className="text-[13px] text-fg-muted mt-1">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

function describeDevice(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

const fmt = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function AccountSettings({ initialUser, organisations, welcome, policyBlock = null, booksHref = null }: { initialUser: AccountUser; organisations: AccountOrg[]; welcome: boolean; policyBlock?: string | null; booksHref?: string | null }) {
  const [user, setUser] = useState(initialUser);
  const hasPassword = user.authProvider === "password" || user.authProvider === "google+password" || user.authProvider === "demo-seed";

  // Profile
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState(user.title ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const r = await postJson<{ user?: AccountUser }>("/api/auth/profile", { name, title, phone }, "PATCH");
    setSavingProfile(false);
    if (!r.ok || !r.json.user) return toast.error(r.json.error ?? "Couldn't save your profile.");
    setUser((u) => ({ ...u, ...r.json.user }));
    notifyAuthChanged();
    toast.success("Profile saved");
  };

  const resendVerification = async () => {
    const r = await postJson<{ delivered?: boolean }>("/api/auth/verify-email/resend", {});
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't send the email.");
    toast.success("Verification email sent. Check your inbox.");
  };

  // Email change
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const submitEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailErr(null);
    const r = await postJson<{ message?: string }>("/api/auth/email", { newEmail, password: emailPassword });
    if (!r.ok) return setEmailErr(r.json.error ?? "Couldn't start the change.");
    setEmailOpen(false);
    setEmailPassword("");
    toast.success(r.json.message ?? "Check your new inbox to confirm.");
  };

  // Password
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);
  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setSavingPw(true);
    const r = await postJson<{ message?: string }>("/api/auth/password", { currentPassword: hasPassword ? currentPw : undefined, newPassword: newPw });
    setSavingPw(false);
    if (!r.ok) return setPwErr(r.json.error ?? "Couldn't update your password.");
    setCurrentPw("");
    setNewPw("");
    if (!hasPassword) setUser((u) => ({ ...u, authProvider: "google+password" }));
    toast.success(r.json.message ?? "Password updated");
    void loadSessions();
  };

  // Two-step verification
  const [enroll, setEnroll] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaErr, setMfaErr] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [disablePw, setDisablePw] = useState("");
  const [regenOpen, setRegenOpen] = useState(false);

  const startEnroll = async () => {
    setMfaErr(null);
    const r = await postJson<{ secret?: string; otpauthUri?: string }>("/api/auth/mfa/enroll", {});
    if (!r.ok || !r.json.secret || !r.json.otpauthUri) return toast.error(r.json.error ?? "Couldn't start setup.");
    const qr = await QRCode.toDataURL(r.json.otpauthUri, { margin: 1, width: 192 });
    setEnroll({ secret: r.json.secret, uri: r.json.otpauthUri, qr });
  };

  const confirmEnroll = async (e: FormEvent) => {
    e.preventDefault();
    setMfaErr(null);
    const r = await postJson<{ recoveryCodes?: string[] }>("/api/auth/mfa/verify", { code: mfaCode });
    if (!r.ok) return setMfaErr(r.json.error ?? "That code didn't work.");
    setEnroll(null);
    setMfaCode("");
    setRecoveryCodes(r.json.recoveryCodes ?? []);
    setUser((u) => ({ ...u, mfaEnabled: true, recoveryCodesRemaining: r.json.recoveryCodes?.length ?? 10 }));
    void loadSessions();
  };

  const disableMfa = async (e: FormEvent) => {
    e.preventDefault();
    setMfaErr(null);
    const r = await postJson("/api/auth/mfa/disable", { code: disableCode, password: hasPassword ? disablePw : undefined });
    if (!r.ok) return setMfaErr(r.json.error ?? "Couldn't turn off two-step verification.");
    setDisableOpen(false);
    setDisableCode("");
    setDisablePw("");
    setUser((u) => ({ ...u, mfaEnabled: false, recoveryCodesRemaining: 0 }));
    toast.success("Two-step verification is off");
  };

  const regenerate = async (e: FormEvent) => {
    e.preventDefault();
    setMfaErr(null);
    const r = await postJson<{ recoveryCodes?: string[] }>("/api/auth/mfa/recovery-codes", { code: mfaCode });
    if (!r.ok) return setMfaErr(r.json.error ?? "That code didn't work.");
    setRegenOpen(false);
    setMfaCode("");
    setRecoveryCodes(r.json.recoveryCodes ?? []);
    setUser((u) => ({ ...u, recoveryCodesRemaining: r.json.recoveryCodes?.length ?? 10 }));
  };

  const downloadCodes = () => {
    if (!recoveryCodes) return;
    const blob = new Blob(
      [`Stakethread recovery codes for ${user.email}\nEach code works once. Keep them somewhere safe.\n\n${recoveryCodes.join("\n")}\n`],
      { type: "text/plain" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "stakethread-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Sessions
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const loadSessions = useCallback(async () => {
    const res = await fetch("/api/auth/sessions", { cache: "no-store" });
    if (res.ok) setSessions(((await res.json()) as { sessions: SessionRow[] }).sessions);
  }, []);
  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const revoke = async (id: string, current: boolean) => {
    const res = await fetch(`/api/auth/sessions/${id}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Couldn't sign out that device.");
    if (current) {
      // This browser's own session was ended: drop its local data and reload onto sign-in.
      clearAccountLocalData(window.localStorage, window.sessionStorage);
      window.location.replace("/auth?signedOut=1");
      return;
    }
    toast.success("Device signed out");
    void loadSessions();
  };

  const signOutEverywhere = async () => {
    await signOut({ everywhere: true, disablePush: disablePushOnThisDevice });
  };

  // Delete account
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteErr(null);
    const r = await postJson("/api/account", { password: hasPassword ? deletePw : undefined, confirm: deleteConfirm }, "DELETE");
    if (!r.ok) return setDeleteErr(r.json.error ?? "Couldn't delete your account.");
    clearAccountLocalData(window.localStorage, window.sessionStorage);
    window.location.replace("/");
  };

  return (
    <div className="page space-y-8 max-w-3xl">
      <div className="space-y-2">
        <h1 className="page-title text-fg">Account &amp; security</h1>
        <p className="text-sm text-fg-secondary">Your profile, how you sign in, and the devices signed in to your account.</p>
      </div>

      {policyBlock && (
        <NoticeBanner tone="rose" title={policyBlock === "org_ip_not_allowed" || policyBlock === "ip_not_allowed" ? "Your organisation only allows access from approved networks" : "Your organisation requires two-step verification"}>
          {policyBlock === "org_ip_not_allowed" || policyBlock === "ip_not_allowed"
            ? "Connect from your office network or VPN, or ask an owner to add your address in Security & API."
            : "Turn it on below, then open the company again."}
        </NoticeBanner>
      )}

      {welcome && (
        <Card className="p-5 border-line">
          <p className="text-[13px] text-fg">
            Welcome to Stakethread. Two quick steps keep your company records safe: confirm your email, and turn on two-step verification below.
          </p>
        </Card>
      )}

      <Section title="Profile" description="How you appear to your team and in the audit trail.">
        <form onSubmit={saveProfile} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Job title" hint="For example: Company Secretary, Director">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="organization-title" />
          </Field>
          <Field label="Phone">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" placeholder="+91 98xxx xxxxx" />
          </Field>
          <div className="min-w-0 space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">Email</span>
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 text-[13px] text-fg truncate">{user.email}</span>
              {user.emailVerified ? <Badge tone="emerald">Verified</Badge> : <Badge tone="amber">Not verified</Badge>}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {!user.emailVerified && (
                <button type="button" onClick={resendVerification} className="text-fg-secondary underline hover:text-fg cursor-pointer">
                  Resend confirmation
                </button>
              )}
              {hasPassword && (
                <button type="button" onClick={() => setEmailOpen(true)} className="text-fg-secondary underline hover:text-fg cursor-pointer">
                  Change email
                </button>
              )}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save profile"}</Button>
          </div>
        </form>
      </Section>

      <Section title={hasPassword ? "Password" : "Add a password"} description={hasPassword ? "Changing it signs out your other devices and ends your API keys, calendar link and AI connections." : "You sign in with Google. Add a password as a backup way in."}>
        <form onSubmit={changePassword} className="space-y-4 max-w-sm">
          <FormError message={pwErr} />
          {hasPassword && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-fg-secondary">Current password</span>
              <PasswordInput label="Current password" value={currentPw} onChange={setCurrentPw} autoComplete="current-password" />
            </div>
          )}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">New password</span>
            <PasswordInput label="New password" name="new-password" value={newPw} onChange={setNewPw} autoComplete="new-password" />
            <PasswordChecklist password={newPw} email={user.email} />
          </div>
          <Button type="submit" disabled={savingPw}>
            <KeyRound className="h-3.5 w-3.5" />
            {savingPw ? "Saving…" : hasPassword ? "Change password" : "Add password"}
          </Button>
        </form>
      </Section>

      <Section id="two-step" title="Two-step verification" description="Ask for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and similar) whenever you sign in.">
        <FormError message={mfaErr} />
        {booksHref && !recoveryCodes && (
          <p className="mb-4 text-[14px] text-fg-secondary">
            {user.mfaEnabled ? <Link href={booksHref} className="font-medium text-fg underline underline-offset-4">Back to Books</Link> : "Books needs this. Once it is on, you go straight back there."}
          </p>
        )}
        {recoveryCodes ? (
          <div className="space-y-4">
            <p className="text-[13px] text-fg">
              Save these recovery codes. Each one works once if you lose your phone. They won&apos;t be shown again.
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface-subtle p-4 font-mono text-[13px] text-fg">
              {recoveryCodes.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={downloadCodes}>
                <Download className="h-3.5 w-3.5" /> Download
              </Button>
              {booksHref ? (
                <Link href={booksHref} className="btn btn-primary">I&apos;ve saved them, open Books</Link>
              ) : (
                <Button onClick={() => setRecoveryCodes(null)}>I&apos;ve saved them</Button>
              )}
            </div>
          </div>
        ) : user.mfaEnabled ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span className="text-[13px] text-fg">On.</span>
              <span className="text-[13px] text-fg-muted">{user.recoveryCodesRemaining} recovery codes left.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setRegenOpen(true)}>New recovery codes</Button>
              <Button variant="ghost" onClick={() => setDisableOpen(true)}>Turn off</Button>
            </div>
          </div>
        ) : enroll ? (
          <form onSubmit={confirmEnroll} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enroll.qr} alt="QR code to add Stakethread to your authenticator app" className="h-44 w-44 rounded-lg border border-line bg-white p-1" />
              <div className="space-y-2 text-[13px] text-fg-secondary min-w-0">
                <p>1. Scan this QR code with your authenticator app.</p>
                <p>
                  On your phone? <a href={enroll.uri} className="underline">Open it in your app</a>. Or type this key:
                </p>
                <code className="block break-all rounded-md bg-surface-subtle px-2 py-1.5 font-mono text-xs text-fg">{enroll.secret}</code>
                <p>2. Enter the 6-digit code it shows.</p>
              </div>
            </div>
            <div className="flex gap-2 max-w-sm">
              <Input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="123456" className="font-mono tracking-widest" />
              <Button type="submit">Turn on</Button>
            </div>
            <button type="button" onClick={() => setEnroll(null)} className="text-xs text-fg-muted hover:text-fg cursor-pointer">
              Cancel
            </button>
          </form>
        ) : (
          <Button onClick={startEnroll}>
            <Smartphone className="h-3.5 w-3.5" /> Set up two-step verification
          </Button>
        )}
      </Section>

      <Section title="Where you're signed in" description="Sign out any device you don't recognise. Sessions end after 12 hours, or 2 hours without activity.">
        {!sessions ? (
          <p className="text-[13px] text-fg-muted">Loading…</p>
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Monitor className="h-4 w-4 text-fg-muted shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[13px] text-fg truncate">
                      {describeDevice(s.userAgent)} {s.current && <Badge tone="emerald">This device</Badge>}
                    </p>
                    <p className="text-xs text-fg-muted truncate">
                      {s.ipAddress ?? "Unknown location"} · signed in {fmt(s.createdAt)} · last active {fmt(s.lastSeenAt)}
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => revoke(s.id, s.current)}>
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <Button variant="secondary" onClick={signOutEverywhere}>
            <LogOut className="h-3.5 w-3.5" /> Sign out everywhere
          </Button>
        </div>
      </Section>

      <Section title="Deadlines in your calendar" description="Subscribe once in Google, Outlook or Apple Calendar. New and changed deadlines show up on their own.">
        <CalendarFeedCard />
      </Section>

      <Section title="Organisations" description="Where you have access, and your role in each.">
        {organisations.length === 0 ? (
          <p className="text-[13px] text-fg-muted">You&apos;re not part of any organisation yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {organisations.map((o) => (
              <li key={o.id} className="flex items-center justify-between py-2.5">
                <span className="text-[13px] text-fg">{o.name}</span>
                <Badge>{ROLE_LABEL[o.role] ?? o.role}</Badge>
              </li>
            ))}
          </ul>
        )}
        {organisations.some((o) => o.role === "owner" || o.role === "admin") && (
          <Link href="/settings/security" className="mt-4 inline-flex text-[13px] text-accent hover:underline">
            Organisation sign-in rules, API keys and webhooks →
          </Link>
        )}
      </Section>

      <div id="notifications" className="scroll-mt-24">
        <Section title="Notifications" description="Filing deadline reminders and team activity: choose where they reach you.">
          <NotificationSettings />
        </Section>
      </div>

      <Section title="Your data" description="Download a copy of the personal data we hold about you, or delete your account.">
        <div className="flex flex-wrap gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route download, not a page */}
          <a href="/api/account/export" className="btn btn-secondary">
            <Download className="h-3.5 w-3.5" /> Download my data
          </a>
          <Button variant="danger" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Delete account
          </Button>
        </div>
      </Section>

      <Modal open={emailOpen} onOpenChange={setEmailOpen} title="Change your email" description="We'll send a confirmation link to the new address. Nothing changes until you click it.">
        <form onSubmit={submitEmail} className="space-y-4">
          <FormError message={emailErr} />
          <Field label="New email">
            <Input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} autoComplete="email" />
          </Field>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">Your password</span>
            <PasswordInput label="Your password" value={emailPassword} onChange={setEmailPassword} autoComplete="current-password" />
          </div>
          <Button type="submit">Send confirmation link</Button>
        </form>
      </Modal>

      <Modal open={disableOpen} onOpenChange={setDisableOpen} title="Turn off two-step verification?" description="Your account will be protected by your password only.">
        <form onSubmit={disableMfa} className="space-y-4">
          <Field label="Code from your app, or a recovery code">
            <Input required value={disableCode} onChange={(e) => setDisableCode(e.target.value)} autoComplete="one-time-code" className="font-mono" />
          </Field>
          {hasPassword && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-fg-secondary">Your password</span>
              <PasswordInput label="Your password" value={disablePw} onChange={setDisablePw} autoComplete="current-password" />
            </div>
          )}
          <Button type="submit" variant="danger">Turn off</Button>
        </form>
      </Modal>

      <Modal open={regenOpen} onOpenChange={setRegenOpen} title="Create new recovery codes" description="Your old codes will stop working.">
        <form onSubmit={regenerate} className="space-y-4">
          <Field label="Code from your authenticator app">
            <Input required inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} className="font-mono tracking-widest" />
          </Field>
          <Button type="submit">Create codes</Button>
        </form>
      </Modal>

      <Modal open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete your account?" description="This erases your profile and signs you out everywhere. Company records stay with their companies, as the law requires. This can't be undone.">
        <form onSubmit={deleteAccount} className="space-y-4">
          <FormError message={deleteErr} />
          {hasPassword && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-fg-secondary">Your password</span>
              <PasswordInput label="Your password" value={deletePw} onChange={setDeletePw} autoComplete="current-password" />
            </div>
          )}
          <Field label="Type DELETE to confirm">
            <Input required value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
          </Field>
          <Button type="submit" variant="danger" disabled={deleteConfirm !== "DELETE"}>
            Delete my account
          </Button>
        </form>
      </Modal>
    </div>
  );
}
