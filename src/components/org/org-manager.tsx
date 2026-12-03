"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileText, PenLine, Plus, ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import {
  ORG_ROLE_LABELS,
  SIGNING_SCOPE_LABELS,
  buildOrgTree,
  createsCycle,
  isDirector,
  primarySignatory,
  type OrgMember,
  type OrgRole,
  type OrgTreeNode,
  type SigningScope,
} from "@/lib/org/types";
import { CompanySwitcher } from "@/components/ops/company-switcher";
import { useEscapeToClose } from "@/components/ui/primitives";

interface Props {
  letterhead: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initial: OrgMember[];
}

type Draft = Omit<OrgMember, "id" | "companyId" | "updatedAt"> & { id?: string };

const EMPTY: Draft = {
  fullName: "",
  designation: "",
  role: "employee",
  department: "",
  email: "",
  phone: "",
  din: "",
  pan: "",
  address: "",
  reportsTo: null,
  isSignatory: false,
  signingScopes: [],
  signingLimit: 0,
  signOrder: 100,
  appointedOn: "",
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function OrgManager({ letterhead, companies, initial }: Props) {
  const [members, setMembers] = useState<OrgMember[]>(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"chart" | "signatories">("chart");
  useEscapeToClose(!!draft, () => setDraft(null));

  const tree = useMemo(() => buildOrgTree(members), [members]);
  const directors = members.filter(isDirector);
  const signers = members.filter((m) => m.isSignatory);
  const primary = primarySignatory(members);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (draft.id && createsCycle(members, draft.id, draft.reportsTo)) {
      toast.error("That would make a reporting loop.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ops/org", {
        method: draft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, companyId: letterhead.id }),
      });
      const data = (await res.json()) as { member?: OrgMember; error?: string };
      if (!res.ok || !data.member) throw new Error(data.error || "Couldn't save.");
      setMembers((prev) => (draft.id ? prev.map((m) => (m.id === draft.id ? data.member! : m)) : [...prev, data.member!]));
      toast.success(draft.id ? "Saved." : `${data.member.fullName} added.`);
      setDraft(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (m: OrgMember) => {
    const res = await fetch(`/api/ops/org?company=${encodeURIComponent(letterhead.id)}&id=${encodeURIComponent(m.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Couldn't remove.");
      return;
    }
    setMembers((prev) => prev.filter((x) => x.id !== m.id).map((x) => (x.reportsTo === m.id ? { ...x, reportsTo: m.reportsTo } : x)));
    setDraft(null);
    toast.success(`${m.fullName} removed. Their reports now report to their manager.`);
  };

  return (
    <div className="page max-w-[1240px] space-y-6">
      <CompanySwitcher companies={companies} activeCompany={letterhead} />

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title text-fg">Org chart</h1>
          <p className="text-sm text-fg-secondary mt-1 max-w-[62ch]">
            Directors, officers and team, who reports to whom, and who may sign what. Every template uses this to fill in
            names, DINs and signatures.
          </p>
        </div>
        <div className="flex gap-1.5">
          <Link href={`/templates?company=${encodeURIComponent(letterhead.id)}`} className="btn btn-secondary btn-sm">
            <FileText className="h-3.5 w-3.5" /> <span>Templates</span>
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setDraft({ ...EMPTY })}>
            <Plus className="h-3.5 w-3.5" /> <span>Add person</span>
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="People" value={members.length} />
        <Stat label="Directors" value={directors.length} warn={directors.length > 0 && directors.length < 2 ? "A private company needs at least 2" : undefined} />
        <Stat label="Signatories" value={signers.length} />
        <Stat label="Signs by default" text={primary?.fullName ?? letterhead.signatoryName ?? "Not set"} />
      </div>

      <div className="inline-flex rounded-full border border-line p-0.5 text-xs" role="tablist">
        {(
          [
            ["chart", "Reporting lines"],
            ["signatories", "Who can sign"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`rounded-full px-3.5 py-1.5 font-medium cursor-pointer transition ${
              view === id ? "bg-fg text-canvas" : "text-fg-secondary hover:text-fg"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {members.length === 0 ? (
        <div className="surface-card rounded-xl p-8 text-center space-y-3">
          <UserRound className="h-8 w-8 mx-auto text-fg-muted" />
          <p className="text-sm text-fg-secondary max-w-[46ch] mx-auto">
            Start with your directors. Add their DIN and mark who signs, and every resolution, agreement and letter will be
            ready to sign without retyping.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setDraft({ ...EMPTY, role: "director", designation: "Director", isSignatory: true, signingScopes: ["all"], signOrder: 1 })}
          >
            <Plus className="h-3.5 w-3.5" /> Add first director
          </button>
        </div>
      ) : view === "chart" ? (
        <div className="surface-card rounded-xl p-4 sm:p-5 overflow-x-auto">
          <ul className="space-y-1.5 min-w-[320px]">
            {tree.map((n) => (
              <TreeRow key={n.member.id} node={n} depth={0} onEdit={(m) => setDraft({ ...m })} />
            ))}
          </ul>
        </div>
      ) : (
        <div className="surface-card rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-fg-muted border-b border-line">
                <th className="py-2.5 px-4 font-semibold">Person</th>
                {(Object.keys(SIGNING_SCOPE_LABELS) as SigningScope[]).map((s) => (
                  <th key={s} className="py-2.5 px-2 font-semibold whitespace-nowrap">
                    {SIGNING_SCOPE_LABELS[s]}
                  </th>
                ))}
                <th className="py-2.5 px-4 font-semibold text-right">Alone up to</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {signers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-5 px-4 text-fg-secondary">
                    Nobody is marked as a signatory yet. Edit a director and turn on &ldquo;Can sign for the company&rdquo;.
                  </td>
                </tr>
              )}
              {signers
                .sort((a, b) => a.signOrder - b.signOrder)
                .map((m) => (
                  <tr key={m.id} className="hover:bg-fg/[0.02]">
                    <td className="py-2.5 px-4">
                      <button type="button" className="font-semibold text-fg hover:text-brand cursor-pointer" onClick={() => setDraft({ ...m })}>
                        {m.fullName}
                      </button>
                      <p className="text-fg-muted">{m.designation}</p>
                    </td>
                    {(Object.keys(SIGNING_SCOPE_LABELS) as SigningScope[]).map((s) => {
                      const ok = m.signingScopes.includes("all") || m.signingScopes.includes(s);
                      return (
                        <td key={s} className="py-2.5 px-2">
                          {ok ? <ShieldCheck className="h-4 w-4 text-pos" aria-label="Yes" /> : <span className="text-fg-muted">—</span>}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 text-right font-num">{m.signingLimit ? inr(m.signingLimit) : "No limit"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {draft && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={draft.id ? "Edit person" : "Add person"}>
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={() => setDraft(null)} />
          <form onSubmit={save} className="glass-solid relative h-full w-full max-w-[460px] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">{draft.id ? "Edit person" : "Add person"}</h2>
              <button type="button" onClick={() => setDraft(null)} className="p-1.5 rounded-md hover:bg-fg/5 cursor-pointer" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <PersonForm draft={draft} members={members} onChange={setDraft} />
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
              {draft.id ? (
                <button
                  type="button"
                  onClick={() => {
                    const m = members.find((x) => x.id === draft.id);
                    if (m) void remove(m);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-late hover:underline cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              ) : (
                <span />
              )}
              <button type="submit" disabled={saving} className="btn btn-primary btn-sm disabled:opacity-60">
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, text, warn }: { label: string; value?: number; text?: string; warn?: string }) {
  return (
    <div className="surface-card rounded-xl px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.1em] text-fg-muted font-semibold">{label}</p>
      <p className="text-lg font-semibold text-fg truncate font-num">{text ?? value}</p>
      {warn && <p className="text-[11px] text-due">{warn}</p>}
    </div>
  );
}

function TreeRow({ node, depth, onEdit }: { node: OrgTreeNode; depth: number; onEdit: (m: OrgMember) => void }) {
  const m = node.member;
  return (
    <li>
      <button
        type="button"
        onClick={() => onEdit(m)}
        className="group w-full flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-fg/[0.04] text-left cursor-pointer"
        style={{ paddingLeft: `${10 + depth * 22}px` }}
      >
        {depth > 0 && <span className="h-px w-3 bg-line shrink-0" aria-hidden="true" />}
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand/10 text-brand text-xs font-semibold">
          {m.fullName
            .split(/\s+/)
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-fg truncate">{m.fullName}</span>
          <span className="block text-xs text-fg-muted truncate">
            {m.designation || ORG_ROLE_LABELS[m.role]}
            {m.din ? ` · DIN ${m.din}` : ""}
          </span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {isDirector(m) && <span className="rounded-full bg-chart-2/12 text-chart-2 px-2 py-0.5 text-[11px] font-medium">Board</span>}
          {m.isSignatory && <span className="rounded-full bg-pos/12 text-pos px-2 py-0.5 text-[11px] font-medium">Signs</span>}
          <PenLine className="h-3.5 w-3.5 text-fg-muted opacity-0 group-hover:opacity-100" />
        </span>
      </button>
      {node.children.length > 0 && (
        <ul className="space-y-1">
          {node.children.map((c) => (
            <TreeRow key={c.member.id} node={c} depth={depth + 1} onEdit={onEdit} />
          ))}
        </ul>
      )}
    </li>
  );
}

function PersonForm({ draft, members, onChange }: { draft: Draft; members: OrgMember[]; onChange: (d: Draft) => void }) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => onChange({ ...draft, [k]: v });
  const input = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:ring-2 focus:ring-brand/35";
  const lbl = "block text-xs font-medium text-fg-secondary mb-1";
  const director = ["director", "independent-director", "nominee-director"].includes(draft.role);
  const managers = members.filter((m) => m.id !== draft.id && !(draft.id && createsCycle(members, draft.id, m.id)));

  return (
    <div className="space-y-3.5">
      <div>
        <label className={lbl} htmlFor="o-name">Full name *</label>
        <input id="o-name" required autoFocus className={input} value={draft.fullName} onChange={(e) => set("fullName", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={lbl} htmlFor="o-role">Role</label>
          <select id="o-role" className={input} value={draft.role} onChange={(e) => set("role", e.target.value as OrgRole)}>
            {(Object.keys(ORG_ROLE_LABELS) as OrgRole[]).map((r) => (
              <option key={r} value={r}>{ORG_ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={lbl} htmlFor="o-des">Designation</label>
          <input id="o-des" className={input} placeholder="Managing Director" value={draft.designation} onChange={(e) => set("designation", e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={lbl} htmlFor="o-rep">Reports to</label>
          <select id="o-rep" className={input} value={draft.reportsTo ?? ""} onChange={(e) => set("reportsTo", e.target.value || null)}>
            <option value="">Nobody (top level)</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>{m.fullName}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={lbl} htmlFor="o-dep">Team</label>
          <input id="o-dep" className={input} value={draft.department} onChange={(e) => set("department", e.target.value)} />
        </div>
      </div>
      {director && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={lbl} htmlFor="o-din">DIN</label>
            <input id="o-din" inputMode="numeric" maxLength={8} className={input} value={draft.din} onChange={(e) => set("din", e.target.value.replace(/\D/g, ""))} />
          </div>
          <div>
            <label className={lbl} htmlFor="o-appt">Appointed on</label>
            <input id="o-appt" type="date" className={input} value={draft.appointedOn} onChange={(e) => set("appointedOn", e.target.value)} />
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={lbl} htmlFor="o-email">Email</label>
          <input id="o-email" type="email" className={input} value={draft.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div>
          <label className={lbl} htmlFor="o-pan">PAN</label>
          <input id="o-pan" maxLength={10} className={input} value={draft.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} />
        </div>
      </div>
      <div>
        <label className={lbl} htmlFor="o-addr">Address (used in agreements and consents)</label>
        <textarea id="o-addr" rows={2} className={input} value={draft.address} onChange={(e) => set("address", e.target.value)} />
      </div>

      <div className="rounded-lg border border-line p-3 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-sm text-fg font-medium">Can sign for the company</span>
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--brand)]"
            checked={draft.isSignatory}
            onChange={(e) =>
              onChange({ ...draft, isSignatory: e.target.checked, signingScopes: e.target.checked ? (draft.signingScopes.length ? draft.signingScopes : ["all"]) : [] })
            }
          />
        </label>
        {draft.isSignatory && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(SIGNING_SCOPE_LABELS) as SigningScope[]).map((s) => {
                const on = draft.signingScopes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      let next = on ? draft.signingScopes.filter((x) => x !== s) : [...draft.signingScopes, s];
                      if (s === "all" && !on) next = ["all"];
                      else if (s !== "all") next = next.filter((x) => x !== "all");
                      set("signingScopes", next.length ? next : ["all"]);
                    }}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                      on ? "bg-fg text-canvas border-transparent" : "border-line text-fg-secondary"
                    }`}
                  >
                    {SIGNING_SCOPE_LABELS[s]}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={lbl} htmlFor="o-lim">Can sign alone up to (₹, 0 = no limit)</label>
                <input id="o-lim" inputMode="numeric" className={input} value={draft.signingLimit || ""} onChange={(e) => set("signingLimit", Number(e.target.value.replace(/\D/g, "")) || 0)} />
              </div>
              <div>
                <label className={lbl} htmlFor="o-ord">Signing order (1 signs first)</label>
                <input id="o-ord" inputMode="numeric" className={input} value={draft.signOrder} onChange={(e) => set("signOrder", Number(e.target.value.replace(/\D/g, "")) || 100)} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
