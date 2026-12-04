"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Modal } from "@/components/ui/primitives";
import { NEVER_GRANTABLE, PERMISSION_GROUPS } from "@/lib/access/member-access-rules";
import { ORG_ROLE_LABELS, orgPermissions, type OrgRole, type Permission } from "@/lib/access/rbac";

export interface MemberAccessValue {
  granted: Permission[];
  revoked: Permission[];
  companyIds: string[] | null;
}

/**
 * The primary user's per-member access editor: which permissions this member has (starting from
 * their role) and which companies they may work on. Saves through PUT /api/org/members/[userId].
 */
export function MemberAccessEditor({
  open,
  onOpenChange,
  member,
  companies,
  myPermissions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: { userId: string; name: string; role: OrgRole; access?: MemberAccessValue };
  companies: { id: string; name: string }[];
  myPermissions: ReadonlySet<string>;
  onSaved: (access: MemberAccessValue) => void;
}) {
  const roleDefaults = useMemo(() => orgPermissions(member.role), [member.role]);
  const initial = useMemo(() => {
    const set = new Set<Permission>(roleDefaults);
    for (const p of member.access?.granted ?? []) set.add(p);
    for (const p of member.access?.revoked ?? []) set.delete(p);
    return set;
  }, [roleDefaults, member.access]);
  const [checked, setChecked] = useState<Set<Permission>>(initial);
  const [limit, setLimit] = useState(member.access?.companyIds != null);
  const [picked, setPicked] = useState<Set<string>>(new Set(member.access?.companyIds ?? []));
  const [saving, setSaving] = useState(false);

  const toggle = (p: Permission) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  const granted = [...checked].filter((p) => !roleDefaults.has(p));
  const revoked = [...roleDefaults].filter((p) => !checked.has(p));

  const save = async () => {
    if (limit && picked.size === 0) {
      toast.error("Pick at least one company, or choose all companies.");
      return;
    }
    setSaving(true);
    try {
      const body: MemberAccessValue = { granted, revoked, companyIds: limit ? [...picked] : null };
      const res = await fetch(`/api/org/members/${encodeURIComponent(member.userId)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; access?: MemberAccessValue };
      if (!res.ok) {
        toast.error(j.error ?? "Couldn't save access.");
        return;
      }
      toast.success(`Access saved for ${member.name}.`);
      onSaved(j.access ?? body);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Access for ${member.name}`}
      description={`Starts from the ${ORG_ROLE_LABELS[member.role].label} role. Tick or untick to change what this person can do.`}
    >
      <div className="space-y-5 max-h-[60vh] overflow-y-auto pr-1">
        <fieldset className="space-y-2">
          <legend className="section-title text-fg">Companies</legend>
          <label className="flex items-center gap-2 text-[14px] text-fg">
            <input type="radio" name="company-scope" checked={!limit} onChange={() => setLimit(false)} />
            Every company in this organisation
          </label>
          <label className="flex items-center gap-2 text-[14px] text-fg">
            <input type="radio" name="company-scope" checked={limit} onChange={() => setLimit(true)} />
            Only the companies I pick
          </label>
          {limit && (
            <ul className="ml-6 space-y-1.5">
              {companies.length === 0 && <li className="text-[13px] text-fg-muted">No companies yet.</li>}
              {companies.map((c) => (
                <li key={c.id}>
                  <label className="flex items-center gap-2 text-[14px] text-fg">
                    <input
                      type="checkbox"
                      checked={picked.has(c.id)}
                      onChange={() =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(c.id)) next.delete(c.id);
                          else next.add(c.id);
                          return next;
                        })
                      }
                    />
                    {c.name}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        {PERMISSION_GROUPS.map((g) => (
          <fieldset key={g.id} className="space-y-1.5">
            <legend className="section-title text-fg">{g.label}</legend>
            {g.perms.map(({ perm, label }) => {
              const fromRole = roleDefaults.has(perm);
              // You can always take a permission away; you can only add one you hold yourself.
              const canAdd = !NEVER_GRANTABLE.has(perm) && myPermissions.has(perm);
              const disabled = !fromRole && !canAdd;
              return (
                <label key={perm} className={`flex items-center gap-2 text-[14px] ${disabled ? "text-fg-faint" : "text-fg"}`}>
                  <input type="checkbox" checked={checked.has(perm)} disabled={disabled} onChange={() => toggle(perm)} />
                  <span>{label}</span>
                  {fromRole && !checked.has(perm) && <span className="text-[12px] text-fg-muted">(removed from role)</span>}
                  {!fromRole && checked.has(perm) && <span className="text-[12px] text-fg-muted">(added)</span>}
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <button
          type="button"
          className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer"
          onClick={() => {
            setChecked(new Set(roleDefaults));
            setLimit(false);
            setPicked(new Set());
          }}
        >
          Reset to role
        </button>
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? "Saving…" : "Save access"}
        </Button>
      </div>
    </Modal>
  );
}
