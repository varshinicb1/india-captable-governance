"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/primitives";
import { RULE_LABEL, type ApprovalRule } from "@/lib/esign/labels";
import { addDays } from "@/lib/board/rules";
import { circularResolutionDraft, type DraftCompany } from "@/lib/board/drafts";
import type { BoardDirector } from "@/lib/board/store";
import { api, today } from "./shared";

export interface ComposePreset {
  rule: ApprovalRule;
  title?: string;
  body?: string;
  meetingId?: string;
  kind?: "document" | "circular_resolution" | "minutes" | "members_resolution";
}

interface SignerRow {
  name: string;
  email: string;
  role: string;
  weight: string;
  interested: boolean;
}

const MEMBER_RULES: ApprovalRule[] = ["ordinary", "special", "consent_95"];

export function ComposeDialog(props: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  companyId: string;
  company: DraftCompany;
  directors: BoardDirector[];
  preset: ComposePreset | null;
  onCreated: (id: string) => void;
}) {
  return (
    <Modal open={props.open} onOpenChange={props.onOpenChange} title="Send for approval or signature" description="People sign on their phone or computer through a private link. Every step is recorded.">
      {props.open && <ComposeForm {...props} />}
    </Modal>
  );
}

function initialSigners(rule: ApprovalRule, directors: BoardDirector[]): SignerRow[] {
  if (MEMBER_RULES.includes(rule)) return [{ name: "", email: "", role: "Member", weight: "", interested: false }];
  const rows = directors.filter((d) => d.active && d.email).map((d) => ({ name: d.name, email: d.email, role: d.designation || "Director", weight: "1", interested: false }));
  return rows.length ? rows : [{ name: "", email: "", role: "Director", weight: "1", interested: false }];
}

function ComposeForm({
  onOpenChange,
  companyId,
  company,
  directors,
  preset,
  onCreated,
}: {
  onOpenChange: (o: boolean) => void;
  companyId: string;
  company: DraftCompany;
  directors: BoardDirector[];
  preset: ComposePreset | null;
  onCreated: (id: string) => void;
}) {
  const r0 = preset?.rule ?? "sec175";
  const [rule, setRule] = useState<ApprovalRule>(r0);
  const [title, setTitle] = useState(preset?.title ?? "");
  const [body, setBody] = useState(preset?.body ?? (r0 === "sec175" ? circularResolutionDraft(company, "[Subject]", "[resolution text]", today(), addDays(today(), 7)) : ""));
  const [dueDays, setDueDays] = useState(r0 === "sec175" ? 7 : 14);
  const [signers, setSigners] = useState<SignerRow[]>(() => initialSigners(r0, directors));
  const [busy, setBusy] = useState(false);

  const members = MEMBER_RULES.includes(rule);

  const save = async (send: boolean) => {
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/api/board/esign", {
        body: {
          companyId,
          rule,
          kind: preset?.kind ?? (rule === "sec175" ? "circular_resolution" : members ? "members_resolution" : "document"),
          meetingId: preset?.meetingId,
          title,
          body,
          dueDays,
          signers: signers.filter((s) => s.name || s.email).map((s) => ({ ...s, weight: Number(s.weight) || (members ? 0 : 1) })),
        },
      });
      if (send) {
        const r = await api<{ delivery: Array<{ emailed: boolean }> }>(`/api/board/esign/${id}`, { method: "PATCH", body: { action: "send" } });
        const emailed = r.delivery.filter((d) => d.emailed).length;
        toast.success(emailed ? `Sent to ${emailed} signer${emailed === 1 ? "" : "s"} by email.` : "Ready. Copy each private link and send it to the signer.");
      } else toast.success("Draft saved.");
      onOpenChange(false);
      onCreated(id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  const set = (i: number, patch: Partial<SignerRow>) => setSigners((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
      <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">How is it approved?</span>
          <select className="field" value={rule} onChange={(e) => { const r = e.target.value as ApprovalRule; if (MEMBER_RULES.includes(r) !== MEMBER_RULES.includes(rule)) setSigners(initialSigners(r, directors)); setRule(r); }}>
            {(Object.keys(RULE_LABEL) as ApprovalRule[]).map((r) => (
              <option key={r} value={r}>
                {RULE_LABEL[r]}
              </option>
            ))}
          </select>
          {members && (
            <span className="block text-xs text-fg-muted">
              Members can&apos;t pass resolutions in writing outside a meeting, except by postal ballot (Sec 110). Use this to collect votes ahead of a general meeting, or to get the written consent to shorter notice.
            </span>
          )}
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">Title</span>
          <input className="field" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Approve allotment of 1,000 equity shares" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">Text people will sign</span>
          <textarea className="field font-mono text-[13px]" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">Days to respond</span>
          <input className="field max-w-[8rem] font-num" type="number" min={1} max={60} value={dueDays} onChange={(e) => setDueDays(Number(e.target.value))} />
          {rule === "sec175" && <span className="block text-xs text-fg-muted">SS-1 allows up to 7 days for directors to reply.</span>}
        </label>

        <div className="space-y-2">
          <p className="text-[13px] font-medium text-fg-secondary">{members ? "Members" : rule === "sec175" ? "Directors" : "Signers"}</p>
          {signers.map((s, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1.3fr_auto_auto] gap-2 items-center rounded-xl border border-line p-2">
              <input className="field" placeholder="Name" value={s.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Signer name" />
              <input className="field" type="email" placeholder="Email" value={s.email} onChange={(e) => set(i, { email: e.target.value })} aria-label="Signer email" />
              {members ? (
                <input className="field w-28 font-num" type="number" min={0} placeholder="Shares" value={s.weight} onChange={(e) => set(i, { weight: e.target.value })} aria-label="Votes (shares)" />
              ) : rule === "sec175" ? (
                <label className="flex items-center gap-1.5 text-xs text-fg-secondary whitespace-nowrap">
                  <input type="checkbox" checked={s.interested} onChange={(e) => set(i, { interested: e.target.checked })} /> Interested
                </label>
              ) : (
                <span />
              )}
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Remove signer" onClick={() => setSigners((rows) => rows.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSigners((r) => [...r, { name: "", email: "", role: members ? "Member" : "Director", weight: members ? "" : "1", interested: false }])}>
            <Plus className="h-3.5 w-3.5" /> Add person
          </button>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => save(false)}>
            Save draft
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || title.trim().length < 3} onClick={() => save(true)}>
            {busy ? "Sending…" : "Send now"}
          </button>
        </div>
      </div>
  );
}
