"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Copy, FileCheck2, Printer, Send, ShieldCheck, ShieldAlert, Undo2, XCircle, BellRing } from "lucide-react";
import { toast } from "sonner";
import { DECISION_LABEL, LEGAL_NOTICE, RULE_LABEL, VERIFICATION_LABEL, type Decision, type Verification } from "@/lib/esign/labels";
import type { EnvelopeRecord, VersionRecord } from "@/lib/esign/store";
import type { EnvelopeEvent } from "@/lib/esign/core";
import { api, copy, fmtDateTime, Redline, Section, StatusChip } from "./shared";

interface Detail {
  envelope: EnvelopeRecord;
  events: EnvelopeEvent[];
  versions: VersionRecord[];
  chain: { valid: boolean; brokenAt: number | null };
  emailCodes: boolean;
}
type Delivery = Array<{ name: string; email: string; url: string | null; emailed: boolean }>;

const ACTION_LABEL: Record<string, string> = {
  created: "Draft created",
  edited: "Draft edited",
  sent: "Sent for signature",
  viewed: "Opened the document",
  otp_sent: "Email code sent",
  responded: "Responded",
  reminded: "Reminder sent (new links)",
  revised: "Re-opened for revision (answers cleared)",
  voided: "Withdrawn",
  closed: "Closed",
};

export function EnvelopePanel({ id, companyName, onBack, onChanged }: { id: string; companyName: string; onBack: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [busy, setBusy] = useState(false);
  const [cmp, setCmp] = useState<[number, number] | null>(null);
  const [cert, setCert] = useState(false);
  const [editing, setEditing] = useState<{ title: string; body: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/board/esign/${id}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load.");
    }
  }, [id]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const r = await api<{ delivery?: Delivery }>(`/api/board/esign/${id}`, { method: "PATCH", body: { action, ...extra } });
      if (r.delivery) {
        setDelivery(r.delivery);
        const emailed = r.delivery.filter((x) => x.emailed).length;
        toast.success(emailed ? `Emailed ${emailed} signer${emailed === 1 ? "" : "s"}.` : "Links ready to share.");
      }
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  };

  if (!d) return <div className="skeleton h-64 rounded-2xl" />;
  const env = d.envelope;
  const answered = env.signers.filter((s) => s.decision).length;
  const versions = d.versions;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> All approvals
        </button>
        <div className="flex flex-wrap gap-2">
          {env.status === "draft" && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setEditing({ title: env.title, body: env.body })}>
                Edit text
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act("send")}>
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </>
          )}
          {env.status === "sent" && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act("remind")}>
                <BellRing className="h-3.5 w-3.5" /> Remind
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => confirm("Re-open as a new draft? Answers so far are cleared (they stay in the audit trail).") && act("revise")}>
                <Undo2 className="h-3.5 w-3.5" /> Revise
              </button>
            </>
          )}
          {(env.status === "draft" || env.status === "sent") && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm("Withdraw this document? Links stop working.") && act("void", { reason: "Withdrawn by sender" })}>
              <XCircle className="h-3.5 w-3.5" /> Withdraw
            </button>
          )}
          {env.status !== "draft" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCert((c) => !c)}>
              <FileCheck2 className="h-3.5 w-3.5" /> {cert ? "Hide certificate" : "Signing certificate"}
            </button>
          )}
        </div>
      </div>

      <div className="no-print space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-fg">{env.title}</h2>
          <StatusChip status={env.status} />
        </div>
        <p className="text-sm text-fg-secondary">
          {RULE_LABEL[env.rule]} · {answered} of {env.signers.length} responded{env.dueAt && env.status === "sent" ? ` · due ${fmtDateTime(env.dueAt)}` : ""}
        </p>
        {env.outcomeReason && <p className="text-sm text-fg-muted">{env.outcomeReason}</p>}
      </div>

      {delivery && delivery.some((x) => x.url) && (
        <div className="no-print rounded-2xl border border-due/30 bg-due-soft p-4 space-y-2">
          <p className="text-sm font-medium text-fg">Send each person their own link</p>
          <p className="text-xs text-fg-secondary">Email delivery isn&apos;t set up yet, so share these by WhatsApp or email yourself. Each link is private to one person and is shown only now.</p>
          {delivery.map((x) =>
            x.url ? (
              <div key={x.email} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-fg min-w-0 truncate">{x.name}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(x.url!).then(() => toast.success(`Link for ${x.name} copied.`))}>
                  <Copy className="h-3.5 w-3.5" /> Copy link
                </button>
              </div>
            ) : null,
          )}
        </div>
      )}

      {editing && (
        <Section title="Edit draft">
          <input className="field" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
          <textarea className="field font-mono text-[13px]" rows={12} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={async () => {
                await act("edit", {
                  title: editing.title,
                  body: editing.body,
                  rule: env.rule,
                  dueDays: env.dueAt ? Math.max(1, Math.round((new Date(env.dueAt).getTime() - Date.now()) / 86_400_000)) : undefined,
                  signers: env.signers.map((s) => ({ name: s.name, email: s.email, role: s.role, weight: s.weight, interested: s.interested })),
                });
                setEditing(null);
              }}
            >
              Save as new version
            </button>
          </div>
        </Section>
      )}

      {cert ? (
        <Certificate d={d} companyName={companyName} />
      ) : (
        <>
          <Section title="Signers">
            <div className="divide-y divide-line">
              {env.signers.map((s) => (
                <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg truncate">
                      {s.name} <span className="text-fg-muted font-normal">· {s.role}</span>
                      {s.interested && <span className="chip ml-2 bg-due-soft text-due border-due/25">Interested</span>}
                    </p>
                    <p className="text-xs text-fg-muted truncate">{s.email}{env.rule === "ordinary" || env.rule === "special" || env.rule === "consent_95" ? ` · ${s.weight.toLocaleString("en-IN")} votes` : ""}</p>
                    {s.comment && <p className="text-xs text-fg-secondary mt-1">“{s.comment}”</p>}
                  </div>
                  <div className="text-right text-xs shrink-0 space-y-0.5">
                    <p className={`font-medium ${s.decision && ["decline", "dissent", "against"].includes(s.decision) ? "text-late" : s.decision ? "text-pos" : "text-fg-muted"}`}>
                      {s.decision ? DECISION_LABEL[s.decision as Decision] : s.viewedAt ? "Opened, not answered" : env.status === "draft" ? "Not sent" : "Not opened"}
                    </p>
                    {s.respondedAt && <p className="text-fg-muted">{fmtDateTime(s.respondedAt)}</p>}
                    {s.verification && <p className="text-fg-muted">{s.verification === "link_only" ? "Link only" : s.verification === "email_otp" ? "Email code" : "Verified account"}</p>}
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Document">
            <pre className="whitespace-pre-wrap break-words font-[inherit] text-sm leading-relaxed text-fg max-h-[50vh] overflow-y-auto">{env.body}</pre>
            <p className="font-mono text-[11px] text-fg-muted break-all">Version {env.version} · SHA-256 {env.bodyHash}</p>
          </Section>

          {versions.length > 1 && (
            <Section title={`Versions (${versions.length})`}>
              <div className="flex flex-wrap gap-2 text-xs">
                {versions.map((v, i) =>
                  i === 0 ? null : (
                    <button key={v.version} type="button" className={`btn btn-sm ${cmp?.[1] === v.version ? "btn-primary" : "btn-secondary"}`} onClick={() => setCmp([versions[i - 1]!.version, v.version])}>
                      v{versions[i - 1]!.version} → v{v.version}
                    </button>
                  ),
                )}
              </div>
              {cmp && (
                <Redline before={versions.find((v) => v.version === cmp[0])!.body} after={versions.find((v) => v.version === cmp[1])!.body} />
              )}
            </Section>
          )}

          <Section
            title="Audit trail"
            action={
              <span className={`chip ${d.chain.valid ? "bg-pos-soft text-pos border-pos/25" : "bg-late-soft text-late border-late/25"}`}>
                {d.chain.valid ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                {d.chain.valid ? "Chain intact" : `Broken at step ${d.chain.brokenAt}`}
              </span>
            }
          >
            <EventList events={d.events} />
          </Section>
        </>
      )}
    </div>
  );
}

function EventList({ events }: { events: EnvelopeEvent[] }) {
  return (
    <ol className="space-y-2.5">
      {events.map((e) => (
        <li key={e.seq} className="text-xs">
          <p className="text-fg">
            <span className="font-num text-fg-muted">{e.seq}.</span> {ACTION_LABEL[e.action] ?? e.action}
            {typeof e.detail.decision === "string" ? `: ${DECISION_LABEL[e.detail.decision as Decision]}` : ""} · {e.actor}
          </p>
          <p className="text-fg-muted">
            {fmtDateTime(e.at)}
            {e.ip ? ` · IP ${e.ip}` : ""}
          </p>
          <p className="font-mono text-[10.5px] text-fg-faint break-all">{e.hash}</p>
        </li>
      ))}
    </ol>
  );
}

function Certificate({ d, companyName }: { d: Detail; companyName: string }) {
  const env = d.envelope;
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" /> Print or save as PDF
        </button>
      </div>
      <article className="surface-card rounded-2xl p-6 sm:p-8 space-y-6 print:shadow-none print:border-0 bg-surface-solid">
        <header className="space-y-1 border-b border-line pb-4">
          <p className="eyebrow">Certificate of electronic signature</p>
          <h2 className="text-xl font-semibold text-fg">{env.title}</h2>
          <p className="text-sm text-fg-secondary">
            {companyName} · {RULE_LABEL[env.rule]}
          </p>
          <p className="text-sm text-fg">Result: {env.outcomeReason || env.status}</p>
        </header>
        <dl className="grid grid-cols-1 sm:grid-cols-[11rem_1fr] gap-x-4 gap-y-1.5 text-xs">
          <dt className="text-fg-muted">Document fingerprint</dt>
          <dd className="font-mono break-all text-fg">{env.bodyHash}</dd>
          <dt className="text-fg-muted">Certificate fingerprint</dt>
          <dd className="font-mono break-all text-fg">{env.certificateHash ?? "Issued when the document closes"}</dd>
          <dt className="text-fg-muted">Sent</dt>
          <dd className="text-fg">
            {fmtDateTime(env.sentAt)} by {env.createdBy}
          </dd>
          <dt className="text-fg-muted">Closed</dt>
          <dd className="text-fg">{fmtDateTime(env.closedAt)}</dd>
          <dt className="text-fg-muted">Audit trail</dt>
          <dd className="text-fg">{d.chain.valid ? `${d.events.length} events, hash chain intact` : `Hash chain broken at event ${d.chain.brokenAt}`}</dd>
        </dl>
        <div className="space-y-3">
          {env.signers.map((s) => (
            <div key={s.id} className="rounded-xl border border-line p-4 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 break-inside-avoid">
              <div className="text-xs space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-fg">
                  {s.name} · {s.role}
                </p>
                <p className="text-fg-secondary">{s.email}</p>
                <p className="text-fg">{s.decision ? `${DECISION_LABEL[s.decision as Decision]} on ${fmtDateTime(s.respondedAt)}` : "No response"}</p>
                {s.verification && <p className="text-fg-secondary">Identity: {VERIFICATION_LABEL[s.verification as Verification]}</p>}
                {s.ip && <p className="text-fg-muted">IP {s.ip}</p>}
                {s.userAgent && <p className="text-fg-muted break-all">Device: {s.userAgent}</p>}
                {s.documentHash && <p className="font-mono text-[10.5px] text-fg-faint break-all">Signed text {s.documentHash}</p>}
              </div>
              <div className="flex items-center justify-center min-w-[10rem] min-h-[3.5rem] rounded-lg bg-white px-3">
                {s.signatureKind === "drawn" && s.signatureImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.signatureImage} alt={`Signature of ${s.name}`} className="max-h-16" />
                ) : s.signatureText ? (
                  <span className="text-xl italic text-[#111827]" style={{ fontFamily: "'Segoe Script','Brush Script MT','Snell Roundhand',cursive" }}>
                    {s.signatureText}
                  </span>
                ) : (
                  <span className="text-xs text-[#6b7280]">—</span>
                )}
              </div>
            </div>
          ))}
        </div>
        <div>
          <p className="text-sm font-semibold text-fg mb-2">Event log</p>
          <EventList events={d.events} />
        </div>
        <footer className="border-t border-line pt-4 text-[11px] leading-relaxed text-fg-muted space-y-1">
          <p>{LEGAL_NOTICE.short}</p>
          {LEGAL_NOTICE.points.map((p) => (
            <p key={p}>• {p}</p>
          ))}
          <p>Generated by Stakethread. Times are Indian Standard Time.</p>
        </footer>
      </article>
    </div>
  );
}
