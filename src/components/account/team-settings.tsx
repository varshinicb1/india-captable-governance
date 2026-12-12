"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Building2, Crown, KeyRound, MailPlus, Plus, Trash2, UserMinus } from "lucide-react";
import { MemberAccessEditor, type MemberAccessValue } from "./member-access-editor";
import { Badge, Button, Card, Field, Input, Modal, Select } from "@/components/ui/primitives";
import { FormError, PasswordInput, postJson } from "@/components/auth/auth-shell";
import { notifyAuthChanged } from "@/components/auth-security-console";
import {
  canAssignOrgRole,
  canManageOrgMember,
  COMPANY_ROLE_LABELS,
  COMPANY_ROLES,
  ORG_ROLE_LABELS,
  ORG_ROLES,
  type CompanyRole,
  type OrgRole,
} from "@/lib/access/rbac";

export interface TeamOrg {
  id: string;
  name: string;
  kind: string;
  role: OrgRole;
}

export interface TeamCompany {
  id: string;
  name: string;
  slug: string;
  viaOrg: boolean;
}

interface Member {
  userId: string;
  name: string;
  email: string;
  title: string | null;
  role: OrgRole;
  mfaEnabled?: boolean;
  lastLoginAt?: string | null;
  joinedAt: string;
  isYou: boolean;
  access?: MemberAccessValue;
}

interface Invite {
  id: string;
  email: string;
  role: string;
  company: { id: string; name: string; slug: string } | null;
  expiresAt: string;
  expired: boolean;
}

interface CompanyMember {
  userId: string;
  name: string;
  email: string;
  role: CompanyRole;
  holderName?: string | null;
  isYou: boolean;
}

const roleLabel = (r: string) =>
  (ORG_ROLE_LABELS as Record<string, { label: string }>)[r]?.label ?? (COMPANY_ROLE_LABELS as Record<string, { label: string }>)[r]?.label ?? r;

const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "Never");

function hasPasswordProvider(provider: string | undefined) {
  return provider === "password" || provider === "google+password";
}

export function TeamSettings({
  activeOrg,
  organisations,
  companies,
  emailVerified,
  authProvider,
}: {
  activeOrg: TeamOrg | null;
  organisations: TeamOrg[];
  companies: TeamCompany[];
  emailVerified: boolean;
  authProvider: string;
}) {
  const router = useRouter();
  const myRole = activeOrg?.role ?? null;
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [canInvite, setCanInvite] = useState(false);
  const [myPermissions, setMyPermissions] = useState<Set<string>>(new Set());
  const [accessTarget, setAccessTarget] = useState<Member | null>(null);
  const [loading, setLoading] = useState(Boolean(activeOrg));

  const load = useCallback(
    () =>
      fetch("/api/org/members", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((j) => {
          if (j) {
            setMembers(j.members);
            setInvites(j.invitations);
            setCanManage(j.canManage);
            setCanInvite(j.canInvite);
            setMyPermissions(new Set(j.myPermissions ?? []));
          }
          setLoading(false);
        }),
    [],
  );

  useEffect(() => {
    if (activeOrg) void load();
  }, [activeOrg, load]);

  // --- Organisation switcher / creation
  const switchOrg = async (id: string) => {
    const r = await postJson("/api/org/switch", { organisationId: id });
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't switch organisation.");
    notifyAuthChanged();
    router.refresh();
  };

  const [createOpen, setCreateOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgKind, setNewOrgKind] = useState<"practice" | "company">("practice");
  const [createErr, setCreateErr] = useState<string | null>(null);
  const createOrg = async (e: FormEvent) => {
    e.preventDefault();
    setCreateErr(null);
    const r = await postJson("/api/org", { name: newOrgName, kind: newOrgKind });
    if (!r.ok) return setCreateErr(r.json.error ?? "Couldn't create the organisation.");
    setCreateOpen(false);
    setNewOrgName("");
    toast.success("Organisation created");
    notifyAuthChanged();
    router.refresh();
  };

  // --- Rename
  const [orgName, setOrgName] = useState(activeOrg?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const canEditOrg = myRole === "owner" || myRole === "admin";
  const saveOrgName = async (e: FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    const r = await postJson("/api/org", { name: orgName }, "PATCH");
    setSavingName(false);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't rename the organisation.");
    toast.success("Organisation renamed");
    notifyAuthChanged();
    router.refresh();
  };

  // --- Invite
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteScope, setInviteScope] = useState<"org" | "company">(myRole === "owner" || myRole === "admin" ? "org" : "company");
  const [inviteRole, setInviteRole] = useState<string>(myRole === "owner" || myRole === "admin" ? "professional" : "investor");
  const [inviteCompany, setInviteCompany] = useState(companies[0]?.id ?? "");
  const [inviteHolder, setInviteHolder] = useState("");
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [sendingInvite, setSendingInvite] = useState(false);
  const assignableOrgRoles = ORG_ROLES.filter((r) => canAssignOrgRole(myRole, r));
  const canInviteToOrg = assignableOrgRoles.length > 0 && canInvite;

  const defaultRoleFor = (scope: "org" | "company") =>
    scope === "org" ? (assignableOrgRoles.includes("professional") ? "professional" : (assignableOrgRoles[0] ?? "viewer")) : "investor";
  const changeInviteScope = (scope: "org" | "company") => {
    setInviteScope(scope);
    setInviteRole(defaultRoleFor(scope));
  };

  const sendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setInviteErr(null);
    setSendingInvite(true);
    const body: Record<string, string> = { email: inviteEmail, role: inviteRole };
    if (inviteScope === "company") {
      body.startupId = inviteCompany;
      if ((inviteRole === "employee" || inviteRole === "investor") && inviteHolder.trim()) body.holderName = inviteHolder.trim();
    }
    const r = await postJson<{ delivered?: boolean; shareLink?: string }>("/api/org/invitations", body);
    setSendingInvite(false);
    if (!r.ok) return setInviteErr(r.json.error ?? "Couldn't send the invitation.");
    setInviteOpen(false);
    setInviteEmail("");
    setInviteHolder("");
    if (r.json.delivered) toast.success("Invitation sent");
    else if (r.json.shareLink) {
      const link = r.json.shareLink;
      const copied = await navigator.clipboard?.writeText(link).then(() => true, () => false);
      toast.success(copied ? "Invitation link copied. Send it to them on WhatsApp or email." : "Invitation created. Copy the link and send it to them.", {
        description: "It only works for the email address you entered, for 7 days.",
        duration: 15000,
        action: { label: "Copy link", onClick: () => void navigator.clipboard?.writeText(link) },
      });
    } else toast.success("Invitation created.");
    void load();
  };

  const revokeInvite = async (id: string) => {
    const r = await postJson(`/api/org/invitations/${id}`, {}, "DELETE");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't cancel the invitation.");
    toast.success("Invitation cancelled");
    void load();
  };

  // --- Member role changes
  const changeRole = async (m: Member, role: OrgRole) => {
    const r = await postJson(`/api/org/members/${m.userId}`, { role }, "PATCH");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't change the role.");
    toast.success(`${m.name} is now ${roleLabel(role)}`);
    void load();
  };

  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const removeMember = async () => {
    if (!removeTarget) return;
    const leaving = removeTarget.isYou;
    const r = await postJson(`/api/org/members/${removeTarget.userId}`, {}, "DELETE");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't remove this member.");
    setRemoveTarget(null);
    if (leaving) {
      toast.success("You left the organisation");
      notifyAuthChanged();
      router.push("/account");
      router.refresh();
      return;
    }
    toast.success("Member removed. Their sessions in this organisation end immediately.");
    void load();
  };

  // --- Ownership transfer
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const [transferPw, setTransferPw] = useState("");
  const [transferErr, setTransferErr] = useState<string | null>(null);
  const transfer = async (e: FormEvent) => {
    e.preventDefault();
    setTransferErr(null);
    const r = await postJson("/api/org/transfer", { userId: transferTo, password: transferPw || undefined });
    if (!r.ok) return setTransferErr(r.json.error ?? "Couldn't transfer ownership.");
    setTransferOpen(false);
    setTransferPw("");
    toast.success("Ownership transferred. You're now an admin.");
    notifyAuthChanged();
    router.refresh();
    void load();
  };

  // --- Delete organisation
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletePw, setDeletePw] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const deleteOrg = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteErr(null);
    const r = await postJson("/api/org", { confirmName: deleteConfirm, password: deletePw || undefined }, "DELETE");
    if (!r.ok) return setDeleteErr(r.json.error ?? "Couldn't delete the organisation.");
    setDeleteOpen(false);
    toast.success("Organisation deleted");
    notifyAuthChanged();
    router.push("/account");
    router.refresh();
  };

  const needsPassword = hasPasswordProvider(authProvider);
  const transferCandidates = members.filter((m) => !m.isYou);

  return (
    <div className="page space-y-8 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="page-title text-fg">Team &amp; roles</h1>
          <p className="text-sm text-fg-secondary">Who can see and change your organisation&apos;s companies, and what each person can do.</p>
        </div>
        <div className="flex items-center gap-2">
          {organisations.length > 1 && (
            <Select aria-label="Switch organisation" value={activeOrg?.id ?? ""} onChange={(e) => void switchOrg(e.target.value)} className="w-56">
              {organisations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)} disabled={!emailVerified} title={emailVerified ? undefined : "Verify your email first"}>
            <Plus className="h-3.5 w-3.5" /> New organisation
          </Button>
        </div>
      </div>

      {!activeOrg && (
        <Card className="p-6 text-[13px] text-fg-secondary">
          You aren&apos;t a member of an organisation. You can still work on companies you were invited to directly, listed below, or create your own organisation.
        </Card>
      )}

      {activeOrg && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-fg-muted" />
                <h2 className="text-[15px] font-semibold text-fg">{activeOrg.name}</h2>
                <Badge tone="neutral">{activeOrg.kind === "company" ? "Company workspace" : "CA / CS practice"}</Badge>
              </div>
              <p className="text-[13px] text-fg-muted mt-1">
                Your role: <span className="text-fg font-medium">{roleLabel(activeOrg.role)}</span>. {ORG_ROLE_LABELS[activeOrg.role]?.description}
              </p>
            </div>
            {canInvite && (
              <Button size="sm" onClick={() => setInviteOpen(true)}>
                <MailPlus className="h-3.5 w-3.5" /> Invite people
              </Button>
            )}
          </div>
          {canEditOrg && (
            <form onSubmit={saveOrgName} className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[220px]">
                <Field label="Organisation name">
                  <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} maxLength={160} required />
                </Field>
              </div>
              <Button type="submit" variant="secondary" disabled={savingName || orgName.trim() === activeOrg.name}>
                Save
              </Button>
            </form>
          )}
        </Card>
      )}

      {activeOrg && (
        <Card className="p-0 overflow-hidden">
          <div className="px-6 pt-5 pb-3">
            <h2 className="text-[15px] font-semibold text-fg">Members</h2>
            <p className="text-[13px] text-fg-muted mt-1">
              A role applies to every company in this organisation. Use Access to add or remove permissions for one person, or limit them to some companies.
            </p>
          </div>
          {loading ? (
            <p className="px-6 pb-6 text-[13px] text-fg-muted">Loading…</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {members.map((m) => {
                const manageable = canManage && !m.isYou && canManageOrgMember(myRole, m.role);
                const options = ORG_ROLES.filter((r) => r === m.role || canAssignOrgRole(myRole, r));
                return (
                  <li key={m.userId} className="px-6 py-3.5 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <p className="text-[13px] font-medium text-fg">
                        {m.name} {m.isYou && <span className="text-fg-muted font-normal">(you)</span>}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {m.email}
                        {m.title ? ` · ${m.title}` : ""}
                      </p>
                      {m.access && (m.access.granted.length > 0 || m.access.revoked.length > 0 || m.access.companyIds !== null) && (
                        <p className="text-xs text-fg-secondary mt-0.5">
                          Custom access
                          {m.access.companyIds !== null ? ` · ${m.access.companyIds.length} of ${companies.filter((c) => c.viaOrg).length} companies` : ""}
                          {m.access.granted.length ? ` · ${m.access.granted.length} added` : ""}
                          {m.access.revoked.length ? ` · ${m.access.revoked.length} removed` : ""}
                        </p>
                      )}
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        {m.mfaEnabled ? <Badge tone="emerald">2-step on</Badge> : <Badge tone="amber">2-step off</Badge>}
                        <span className="text-xs text-fg-faint hidden sm:inline">Last sign-in {fmtDate(m.lastLoginAt)}</span>
                      </div>
                    )}
                    {manageable ? (
                      <Select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => void changeRole(m, e.target.value as OrgRole)} className="w-48">
                        {options.map((r) => (
                          <option key={r} value={r}>
                            {ORG_ROLE_LABELS[r].label}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone={m.role === "owner" ? "violet" : "neutral"}>
                        {m.role === "owner" && <Crown className="h-3 w-3" />}
                        {roleLabel(m.role)}
                      </Badge>
                    )}
                    {manageable && m.role !== "owner" && (
                      <Button variant="ghost" size="sm" onClick={() => setAccessTarget(m)} aria-label={`Access for ${m.name}`}>
                        <KeyRound className="h-3.5 w-3.5" aria-hidden /> Access
                      </Button>
                    )}
                    {(manageable || (m.isYou && m.role !== "owner")) && (
                      <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(m)} aria-label={m.isYou ? "Leave organisation" : `Remove ${m.name}`}>
                        <UserMinus className="h-3.5 w-3.5" /> {m.isYou ? "Leave" : "Remove"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {accessTarget && (
        <MemberAccessEditor
          key={accessTarget.userId}
          open
          onOpenChange={(o) => !o && setAccessTarget(null)}
          member={accessTarget}
          companies={companies.filter((c) => c.viaOrg)}
          myPermissions={myPermissions}
          onSaved={(access) => setMembers((prev) => prev.map((x) => (x.userId === accessTarget.userId ? { ...x, access } : x)))}
        />
      )}

      {canManage && invites.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="px-6 pt-5 pb-3">
            <h2 className="text-[15px] font-semibold text-fg">Pending invitations</h2>
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {invites.map((i) => (
              <li key={i.id} className="px-6 py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[13px] text-fg">{i.email}</p>
                  <p className="text-xs text-fg-muted">
                    {roleLabel(i.role)}
                    {i.company ? ` on ${i.company.name}` : ""} · {i.expired ? "Expired" : `Expires ${fmtDate(i.expiresAt)}`}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void revokeInvite(i.id)}>
                  Cancel
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {companies.length > 0 && <CompanyAccess companies={companies} />}

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-fg">What each role can do</h2>
          <Link href="/settings/roles" className="btn btn-secondary btn-sm">Full access table</Link>
        </div>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {ORG_ROLES.map((r) => (
            <div key={r}>
              <p className="text-[13px] font-medium text-fg">{ORG_ROLE_LABELS[r].label}</p>
              <p className="text-xs text-fg-muted">{ORG_ROLE_LABELS[r].description}</p>
            </div>
          ))}
          {COMPANY_ROLES.map((r) => (
            <div key={r}>
              <p className="text-[13px] font-medium text-fg">{COMPANY_ROLE_LABELS[r].label} <span className="text-fg-faint font-normal">(one company)</span></p>
              <p className="text-xs text-fg-muted">{COMPANY_ROLE_LABELS[r].description}</p>
            </div>
          ))}
        </div>
      </Card>

      {myRole === "owner" && (
        <Card className="p-6 space-y-4 border-rose-200 dark:border-rose-900/60">
          <h2 className="text-[15px] font-semibold text-fg">Ownership and deletion</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-fg-muted max-w-lg">Hand the organisation to another verified member. You stay on as an admin.</p>
            <Button variant="secondary" size="sm" onClick={() => setTransferOpen(true)} disabled={transferCandidates.length === 0}>
              <Crown className="h-3.5 w-3.5" /> Transfer ownership
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-fg-muted max-w-lg">
              Deleting removes everyone&apos;s access straight away. Statutory records are kept for the retention period the law requires, then erased.
            </p>
            <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete organisation
            </Button>
          </div>
        </Card>
      )}

      <Modal open={createOpen} onOpenChange={setCreateOpen} title="New organisation" description="You'll be its owner. You can switch between organisations at any time.">
        <form onSubmit={createOrg} className="space-y-4">
          <FormError message={createErr} />
          <Field label="Name">
            <Input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} required maxLength={160} placeholder="e.g. Sharma & Associates" />
          </Field>
          <Field label="Type">
            <Select value={newOrgKind} onChange={(e) => setNewOrgKind(e.target.value as "practice" | "company")}>
              <option value="practice">CA / CS practice managing client companies</option>
              <option value="company">My own company</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={inviteOpen} onOpenChange={setInviteOpen} title="Invite people" description="They'll get an email link that's valid for 7 days. It only works for the address you enter.">
        <form onSubmit={sendInvite} className="space-y-4">
          <FormError message={inviteErr} />
          <Field label="Email address">
            <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required maxLength={160} autoComplete="off" />
          </Field>
          {canInviteToOrg && companies.length > 0 && (
            <Field label="Access to">
              <Select value={inviteScope} onChange={(e) => changeInviteScope(e.target.value as "org" | "company")}>
                <option value="org">The whole organisation</option>
                <option value="company">One company only</option>
              </Select>
            </Field>
          )}
          {inviteScope === "company" && (
            <Field label="Company">
              <Select value={inviteCompany} onChange={(e) => setInviteCompany(e.target.value)} required>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Role">
            <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              {(inviteScope === "org" ? assignableOrgRoles : COMPANY_ROLES).map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-fg-muted -mt-2">
            {inviteScope === "org"
              ? ORG_ROLE_LABELS[inviteRole as OrgRole]?.description
              : COMPANY_ROLE_LABELS[inviteRole as CompanyRole]?.description}
          </p>
          {inviteScope === "company" && (inviteRole === "employee" || inviteRole === "investor") && (
            <Field label="Name on the cap table" hint="Links them to their own grants and shares in the My equity portal. Type it exactly as on the cap table.">
              <Input value={inviteHolder} onChange={(e) => setInviteHolder(e.target.value)} maxLength={160} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={sendingInvite}>
              {sendingInvite ? "Sending…" : "Send invitation"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(removeTarget)}
        onOpenChange={(o) => !o && setRemoveTarget(null)}
        title={removeTarget?.isYou ? "Leave this organisation?" : `Remove ${removeTarget?.name ?? "member"}?`}
        description={
          removeTarget?.isYou
            ? "You'll lose access to its companies straight away. An owner or admin can invite you back."
            : "They lose access to this organisation's companies straight away. Their own account isn't deleted."
        }
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemoveTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void removeMember()}>
            {removeTarget?.isYou ? "Leave" : "Remove"}
          </Button>
        </div>
      </Modal>

      <Modal open={transferOpen} onOpenChange={setTransferOpen} title="Transfer ownership" description="The new owner controls billing and can delete the organisation. You become an admin.">
        <form onSubmit={transfer} className="space-y-4">
          <FormError message={transferErr} />
          <Field label="New owner">
            <Select value={transferTo} onChange={(e) => setTransferTo(e.target.value)} required>
              <option value="">Choose a member</option>
              {transferCandidates.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} ({m.email})
                </option>
              ))}
            </Select>
          </Field>
          {needsPassword && (
            <Field label="Your password">
              <PasswordInput label="Your password" value={transferPw} onChange={setTransferPw} autoComplete="current-password" />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!transferTo}>
              Transfer
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete organisation" description="Everyone loses access immediately. This can't be undone from the app.">
        <form onSubmit={deleteOrg} className="space-y-4">
          <FormError message={deleteErr} />
          <Field label={`Type "${activeOrg?.name ?? ""}" to confirm`}>
            <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} required autoComplete="off" />
          </Field>
          {needsPassword && (
            <Field label="Your password">
              <PasswordInput label="Your password" value={deletePw} onChange={setDeletePw} autoComplete="current-password" />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={deleteConfirm !== activeOrg?.name}>
              Delete organisation
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/** Company-level roles: founders, investors, employees and auditors who only see one company. */
function CompanyAccess({ companies }: { companies: TeamCompany[] }) {
  const [slug, setSlug] = useState(companies[0]!.slug);
  const [data, setData] = useState<{ canManage: boolean; members: CompanyMember[]; invitations: { id: string; email: string; role: string }[] } | null>(null);

  const load = useCallback(
    () =>
      fetch(`/api/startups/${encodeURIComponent(slug)}/members`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { canManage: false, members: [], invitations: [] }))
        .then(setData),
    [slug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (m: CompanyMember, role: CompanyRole) => {
    const r = await postJson(`/api/startups/${encodeURIComponent(slug)}/members/${m.userId}`, { role, holderName: m.holderName ?? null }, "PATCH");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't change the role.");
    toast.success("Role updated");
    void load();
  };

  const remove = async (m: CompanyMember) => {
    const r = await postJson(`/api/startups/${encodeURIComponent(slug)}/members/${m.userId}`, {}, "DELETE");
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't remove access.");
    toast.success(`${m.name} no longer has access to this company`);
    void load();
  };

  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-6 pt-5 pb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-fg">Company access</h2>
          <p className="text-[13px] text-fg-muted mt-1">Founders, investors, employees and auditors who can see one company only.</p>
        </div>
        <Select aria-label="Company" value={slug} onChange={(e) => {
            setData(null);
            setSlug(e.target.value);
          }}
          className="w-56"
        >
          {companies.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="border-t border-line">
        {!data ? (
          <p className="px-6 py-4 text-[13px] text-fg-muted">Loading…</p>
        ) : data.members.length === 0 && data.invitations.length === 0 ? (
          <p className="px-6 py-4 text-[13px] text-fg-muted">Nobody has company-only access yet. Use “Invite people” and choose “One company only”.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.members.map((m) => (
              <li key={m.userId} className="px-6 py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[13px] font-medium text-fg">
                    {m.name} {m.isYou && <span className="text-fg-muted font-normal">(you)</span>}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {m.email}
                    {m.holderName ? ` · holdings of ${m.holderName}` : ""}
                  </p>
                </div>
                {data.canManage && !m.isYou ? (
                  <>
                    <Select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => void change(m, e.target.value as CompanyRole)} className="w-48">
                      {COMPANY_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {COMPANY_ROLE_LABELS[r].label}
                        </option>
                      ))}
                    </Select>
                    <Button variant="ghost" size="sm" onClick={() => void remove(m)}>
                      <UserMinus className="h-3.5 w-3.5" /> Remove
                    </Button>
                  </>
                ) : (
                  <Badge>{roleLabel(m.role)}</Badge>
                )}
              </li>
            ))}
            {data.invitations.map((i) => (
              <li key={i.id} className="px-6 py-3 flex items-center gap-3">
                <div className="flex-1">
                  <p className="text-[13px] text-fg">{i.email}</p>
                  <p className="text-xs text-fg-muted">Invited as {roleLabel(i.role)}</p>
                </div>
                <Badge tone="amber">Pending</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
