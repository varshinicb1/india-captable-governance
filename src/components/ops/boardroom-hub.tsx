"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, FileSignature, Landmark, Plus, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/primitives";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OpsBoardMeetingRecord } from "@/lib/ops/extended-store";
import type { ActionItem, BoardCommittee, BoardDirector } from "@/lib/board/store";
import type { EnvelopeRecord } from "@/lib/esign/store";
import { RULE_LABEL } from "@/lib/esign/labels";
import { boardFrequencyCheck, type MeetingKind } from "@/lib/board/rules";
import { api, CheckRow, fmtDate, Section, StatusChip, Tabs, today } from "@/components/board/shared";
import { ComposeDialog, type ComposePreset } from "@/components/board/compose-dialog";
import { MeetingPanel } from "@/components/board/meeting-panel";
import { EnvelopePanel } from "@/components/board/envelope-panel";
import { AgmPlanner } from "@/components/board/agm-planner";
import { CompanySwitcher } from "./company-switcher";

type Tab = "meetings" | "approvals" | "actions" | "directors" | "agm";

interface BoardroomHubProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialMeetings: OpsBoardMeetingRecord[];
}

const KIND_LABEL: Record<MeetingKind, string> = { board: "Board", committee: "Committee", agm: "AGM", egm: "EGM" };

function readUrl() {
  if (typeof window === "undefined") return { tab: "meetings" as Tab, meeting: null, doc: null };
  const q = new URLSearchParams(window.location.search);
  return { tab: (q.get("tab") as Tab) || "meetings", meeting: q.get("meeting"), doc: q.get("doc") };
}

export function BoardroomHub({ activeCompany, companies, initialMeetings }: BoardroomHubProps) {
  const companyId = activeCompany.id;
  const draftCompany = useMemo(
    () => ({ companyName: activeCompany.companyName, cin: activeCompany.cin, registeredAddress: activeCompany.registeredAddress, email: activeCompany.email }),
    [activeCompany],
  );
  const [tab, setTab] = useState<Tab>("meetings");
  const [meetingId, setMeetingId] = useState<string | null>(null);
  const [docId, setDocId] = useState<string | null>(null);
  const [meetings, setMeetings] = useState(initialMeetings);
  const [envelopes, setEnvelopes] = useState<EnvelopeRecord[] | null>(null);
  const [emailCodes, setEmailCodes] = useState(true);
  const [board, setBoard] = useState<{ directors: BoardDirector[]; committees: BoardCommittee[]; actions: ActionItem[] }>({ directors: [], committees: [], actions: [] });
  const [compose, setCompose] = useState<ComposePreset | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const u = readUrl();
      setTab(u.tab);
      setMeetingId(u.meeting);
      setDocId(u.doc);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const go = useCallback(
    (next: { tab?: Tab; meeting?: string | null; doc?: string | null }) => {
      const t = next.tab ?? tab;
      setTab(t);
      setMeetingId(next.meeting === undefined ? null : next.meeting);
      setDocId(next.doc === undefined ? null : next.doc);
      const q = new URLSearchParams({ company: companyId, tab: t });
      if (next.meeting) q.set("meeting", next.meeting);
      if (next.doc) q.set("doc", next.doc);
      window.history.replaceState(null, "", `/boardroom?${q}`);
      window.scrollTo({ top: 0 });
    },
    [tab, companyId],
  );

  const refresh = useCallback(async () => {
    try {
      const [b, e, m] = await Promise.all([
        api<typeof board>(`/api/board?company=${encodeURIComponent(companyId)}`),
        api<{ envelopes: EnvelopeRecord[]; emailCodes: boolean }>(`/api/board/esign?company=${encodeURIComponent(companyId)}`),
        api<{ meetings: OpsBoardMeetingRecord[] }>(`/api/ops/boardroom?company=${encodeURIComponent(companyId)}`),
      ]);
      setBoard(b);
      setEnvelopes(e.envelopes);
      setEmailCodes(e.emailCodes);
      setMeetings(m.meetings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the boardroom.");
    }
  }, [companyId]);

  useEffect(() => {
    const t = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(t);
  }, [refresh]);

  const year = new Date().getUTCFullYear();
  const boardDates = meetings.filter((m) => m.meetingType === "Board Meeting").map((m) => m.meetingDate);
  const frequency = boardFrequencyCheck(boardDates, year, true);
  const openActions = board.actions.filter((a) => a.status === "open");
  const waiting = (envelopes ?? []).filter((e) => e.status === "sent");

  return (
    <div className="page space-y-8">
      <div className="no-print">
        <CompanySwitcher companies={companies} activeCompany={activeCompany} />
      </div>

      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="page-title text-fg">Board meetings</h1>
          <p className="text-xs text-fg-muted mt-0.5">Meetings, minutes, resolutions by circulation and e-signatures under the Companies Act, 2013 and SS-1 / SS-2.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => setCompose({ rule: "sec175" })} className="btn btn-secondary btn-sm">
            <FileSignature className="h-3.5 w-3.5 text-brand" />
            <span>Circulate a resolution</span>
          </button>
          <button type="button" onClick={() => setScheduleOpen(true)} className="btn btn-primary btn-sm">
            <Plus className="h-3.5 w-3.5" />
            <span>Schedule meeting</span>
          </button>
        </div>
      </div>

      {!meetingId && !docId && (
        <div className="no-print kpi-strip grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line">
          <Kpi label={`Board meetings in ${year}`} value={String(boardDates.filter((d) => d.startsWith(String(year))).length)} />
          <Kpi label="Waiting for signatures" value={String(waiting.length)} />
          <Kpi label="Open action items" value={String(openActions.length)} tone={openActions.some((a) => a.dueDate && a.dueDate < today()) ? "late" : undefined} />
          <Kpi label="Directors on record" value={String(board.directors.filter((d) => d.active).length)} />
        </div>
      )}

      {!meetingId && !docId && (
        <div className="no-print">
          <Tabs<Tab>
            value={tab}
            onChange={(t) => go({ tab: t })}
            items={[
              ["meetings", "Meetings"],
              ["approvals", "Approvals and e-sign"],
              ["actions", "Action items"],
              ["directors", "Directors and committees"],
              ["agm", "AGM planner"],
            ]}
          />
        </div>
      )}

      {meetingId ? (
        <MeetingPanel
          key={meetingId}
          id={meetingId}
          company={draftCompany}
          onBack={() => go({ tab: "meetings" })}
          onOpenEnvelope={(id) => go({ tab: "approvals", doc: id })}
          onCompose={setCompose}
          onChanged={refresh}
        />
      ) : docId ? (
        <EnvelopePanel key={docId} id={docId} companyName={activeCompany.companyName} onBack={() => go({ tab: "approvals" })} onChanged={refresh} />
      ) : tab === "meetings" ? (
        <div className="space-y-4">
          <Section title="Meeting frequency">
            <CheckRow {...frequency} />
            <p className="text-xs text-fg-muted">Companies that are not startups or small companies need four board meetings a year, no more than 120 days apart.</p>
          </Section>
          {meetings.length === 0 ? (
            <Empty text="No meetings yet. Schedule your next board meeting to track notice, quorum and minutes." />
          ) : (
            <div className="space-y-3">
              {meetings.map((m) => (
                <button key={m.id} type="button" onClick={() => go({ tab: "meetings", meeting: m.id })} className="surface-card rounded-2xl p-5 w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:border-line-strong transition">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Landmark className="h-4 w-4 text-brand shrink-0" />
                      <span className="text-[15px] font-semibold text-fg">{m.meetingTitle}</span>
                      <span className="chip bg-surface-subtle text-fg-secondary border-line">{m.meetingType === "AGM / Stockholder" ? "General meeting" : m.meetingType}</span>
                    </div>
                    {m.agendaSummary && <p className="text-xs text-fg-secondary line-clamp-2">{m.agendaSummary}</p>}
                    <p className="text-xs text-fg-muted">
                      {fmtDate(m.meetingDate)} · {m.quorumStatus}
                    </p>
                  </div>
                  <StatusChip status={m.status} />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : tab === "approvals" ? (
        <div className="space-y-4">
          {!emailCodes && (
            <div className="rounded-xl border border-line bg-surface-subtle px-4 py-3 text-[13px] text-fg-secondary">
              Email delivery isn&apos;t switched on yet, so you&apos;ll copy each signer&apos;s private link and send it yourself. Signatures are then recorded as &quot;verified by link only&quot; unless the signer is signed in to a verified Stakethread account. Once email is on, signers confirm with a one-time code.
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCompose({ rule: "sec175" })}>
              Circular resolution (Sec 175)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCompose({ rule: "all_sign", body: "" })}>
              Document for signature
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCompose({ rule: "ordinary", body: "", kind: "members_resolution" })}>
              Members&apos; vote
            </button>
          </div>
          {envelopes === null ? (
            <div className="skeleton h-40 rounded-2xl" />
          ) : envelopes.length === 0 ? (
            <Empty text="Nothing sent yet. Circulate a resolution or send a document to sign; directors sign from their phone." />
          ) : (
            <div className="space-y-3">
              {envelopes.map((e) => {
                const n = e.signers.filter((s) => s.decision).length;
                return (
                  <button key={e.id} type="button" onClick={() => go({ tab: "approvals", doc: e.id })} className="surface-card rounded-2xl p-5 w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[15px] font-semibold text-fg truncate">{e.title}</p>
                      <p className="text-xs text-fg-muted">
                        {RULE_LABEL[e.rule]} · {n} of {e.signers.length} responded
                        {e.status === "sent" && e.dueAt ? ` · due ${fmtDate(e.dueAt)}` : ""}
                      </p>
                    </div>
                    <StatusChip status={e.status} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === "actions" ? (
        <ActionsTab companyId={companyId} actions={board.actions} onChanged={refresh} />
      ) : tab === "directors" ? (
        <DirectorsTab companyId={companyId} directors={board.directors} committees={board.committees} onChanged={refresh} />
      ) : (
        <AgmPlanner companyId={companyId} company={draftCompany} onCreated={(id) => { void refresh(); go({ tab: "meetings", meeting: id }); }} onCompose={setCompose} />
      )}

      <ComposeDialog
        open={compose !== null}
        onOpenChange={(o) => !o && setCompose(null)}
        companyId={companyId}
        company={draftCompany}
        directors={board.directors}
        preset={compose}
        onCreated={(id) => {
          void refresh();
          go({ tab: "approvals", doc: id });
        }}
      />
      <ScheduleDialog open={scheduleOpen} onOpenChange={setScheduleOpen} companyId={companyId} committees={board.committees} onCreated={(id) => { void refresh(); go({ tab: "meetings", meeting: id }); }} />
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "late" }) {
  return (
    <div className="p-4">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <p className={`text-2xl font-semibold font-num mt-1.5 ${tone === "late" ? "text-late" : "text-fg"}`}>{value}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="surface-card rounded-2xl p-8 text-center text-sm text-fg-muted">{text}</div>;
}

function ScheduleDialog({ open, onOpenChange, companyId, committees, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; companyId: string; committees: BoardCommittee[]; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<MeetingKind>("board");
  const [date, setDate] = useState(today());
  const [committeeId, setCommitteeId] = useState("");
  const [agenda, setAgenda] = useState("Confirmation of minutes of the previous meeting\nLeave of absence");
  const [video, setVideo] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Schedule a meeting" description="You can add the notice date, attendance and minutes after.">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const { id } = await api<{ id: string }>("/api/board", { body: { companyId, type: "meeting", title, kind, date, committeeId, agenda: agenda.split("\n") } });
            if (video) await api(`/api/board/${id}?type=meeting`, { method: "PATCH", body: { action: "details", mode: "video" } });
            onOpenChange(false);
            setTitle("");
            onCreated(id);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not schedule.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">Title</span>
          <input className="field" required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q4 board meeting" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-fg-secondary">Type</span>
            <select className="field" value={kind} onChange={(e) => setKind(e.target.value as MeetingKind)}>
              {(Object.keys(KIND_LABEL) as MeetingKind[]).map((k) => (
                <option key={k} value={k} disabled={k === "committee" && committees.length === 0}>
                  {KIND_LABEL[k]}
                  {k === "committee" && committees.length === 0 ? " (add a committee first)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-fg-secondary">Date</span>
            <input className="field font-num" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        {kind === "committee" && (
          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-fg-secondary">Committee</span>
            <select className="field" value={committeeId} onChange={(e) => setCommitteeId(e.target.value)} required>
              <option value="">Choose…</option>
              {committees.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-fg-secondary">Agenda (one item per line)</span>
          <textarea className="field" rows={4} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} /> <Video className="h-4 w-4" /> Held by video conference
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            <CalendarPlus className="h-3.5 w-3.5" /> Schedule
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ActionsTab({ companyId, actions, onChanged }: { companyId: string; actions: ActionItem[]; onChanged: () => void }) {
  const [n, setN] = useState({ title: "", owner: "", dueDate: "" });
  const t = today();
  const toggle = async (a: ActionItem) => {
    await api(`/api/board/${a.id}?type=action`, { method: "PATCH", body: { status: a.status === "done" ? "open" : "done" } }).catch((e) => toast.error(e.message));
    onChanged();
  };
  return (
    <Section title="Action items">
      <p className="text-xs text-fg-muted">Lines starting with ACTION: in minutes become action items. You can also add them here.</p>
      <div className="grid grid-cols-1 sm:grid-cols-[1.6fr_1fr_auto_auto] gap-2">
        <input className="field" placeholder="What needs doing" value={n.title} onChange={(e) => setN({ ...n, title: e.target.value })} />
        <input className="field" placeholder="Owner" value={n.owner} onChange={(e) => setN({ ...n, owner: e.target.value })} />
        <input className="field font-num" type="date" value={n.dueDate} onChange={(e) => setN({ ...n, dueDate: e.target.value })} />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={n.title.trim().length < 3}
          onClick={async () => {
            try {
              await api("/api/board", { body: { companyId, type: "action", ...n } });
              setN({ title: "", owner: "", dueDate: "" });
              onChanged();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not add.");
            }
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>
      {actions.length === 0 ? (
        <p className="text-sm text-fg-muted">No action items.</p>
      ) : (
        <div className="divide-y divide-line">
          {actions.map((a) => (
            <div key={a.id} className="py-2.5 flex items-center gap-3">
              <input type="checkbox" aria-label="Done" checked={a.status === "done"} onChange={() => toggle(a)} />
              <div className="flex-1 min-w-0">
                <p className={`text-sm ${a.status === "done" ? "line-through text-fg-muted" : "text-fg"}`}>{a.title}</p>
                <p className="text-xs text-fg-muted truncate">
                  {a.owner || "Unassigned"}
                  {a.meetingTitle ? ` · from ${a.meetingTitle}` : ""}
                </p>
              </div>
              <span className={`text-xs font-num shrink-0 ${a.status === "open" && a.dueDate && a.dueDate < t ? "text-late font-medium" : "text-fg-muted"}`}>{a.dueDate ? fmtDate(a.dueDate) : ""}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-icon"
                aria-label="Delete"
                onClick={async () => {
                  await api(`/api/board/${a.id}?type=action`, { method: "DELETE" }).catch((e) => toast.error(e.message));
                  onChanged();
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

const COMMITTEE_KINDS = [
  ["audit", "Audit Committee (Sec 177)"],
  ["nrc", "Nomination and Remuneration Committee (Sec 178)"],
  ["csr", "CSR Committee (Sec 135)"],
  ["stakeholders", "Stakeholders Relationship Committee (Sec 178(5))"],
  ["other", "Other committee"],
] as const;

function DirectorsTab({ companyId, directors, committees, onChanged }: { companyId: string; directors: BoardDirector[]; committees: BoardCommittee[]; onChanged: () => void }) {
  const [d, setD] = useState({ name: "", email: "", din: "", designation: "Director", independent: false });
  const [c, setC] = useState<{ name: string; kind: BoardCommittee["kind"]; chair: string; members: string[]; terms: string }>({ name: "", kind: "audit", chair: "", members: [], terms: "" });
  const save = async (body: Record<string, unknown>, done: () => void) => {
    try {
      await api("/api/board", { body: { companyId, ...body } });
      done();
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    }
  };
  return (
    <div className="space-y-4">
      <Section title="Directors">
        <p className="text-xs text-fg-muted">Used for quorum checks, circular resolutions and signing. A private company needs at least two directors.</p>
        <div className="divide-y divide-line">
          {directors.map((x) => (
            <div key={x.id} className="py-2.5 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[12rem]">
                <p className={`text-sm font-medium ${x.active ? "text-fg" : "text-fg-muted line-through"}`}>
                  {x.name} {x.independent && <span className="chip ml-1 bg-surface-subtle text-fg-secondary border-line">Independent</span>}
                </p>
                <p className="text-xs text-fg-muted">
                  {x.designation}
                  {x.din ? ` · DIN ${x.din}` : ""}
                  {x.email ? ` · ${x.email}` : " · no email (can't sign online)"}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await api(`/api/board/${x.id}?type=director`, { method: "PATCH", body: { ...x, active: !x.active } }).catch((e) => toast.error(e.message)); onChanged(); }}>
                {x.active ? "Mark ceased" : "Mark active"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Remove" onClick={async () => { if (!confirm(`Remove ${x.name}?`)) return; await api(`/api/board/${x.id}?type=director`, { method: "DELETE" }).catch((e) => toast.error(e.message)); onChanged(); }}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[1.2fr_1.4fr_0.8fr_1fr_auto_auto] gap-2 items-center">
          <input className="field" placeholder="Name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          <input className="field" type="email" placeholder="Email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />
          <input className="field font-num" placeholder="DIN" inputMode="numeric" maxLength={8} value={d.din} onChange={(e) => setD({ ...d, din: e.target.value })} />
          <input className="field" placeholder="Designation" value={d.designation} onChange={(e) => setD({ ...d, designation: e.target.value })} />
          <label className="flex items-center gap-1.5 text-xs text-fg-secondary whitespace-nowrap">
            <input type="checkbox" checked={d.independent} onChange={(e) => setD({ ...d, independent: e.target.checked })} /> Independent
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={d.name.trim().length < 2} onClick={() => save({ type: "director", ...d }, () => setD({ name: "", email: "", din: "", designation: "Director", independent: false }))}>
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      </Section>

      <Section title="Committees">
        <p className="text-xs text-fg-muted">Audit and Nomination committees are required only for public companies above the Sec 177 / 178 thresholds; many startups set them up voluntarily before an IPO.</p>
        {committees.map((x) => (
          <div key={x.id} className="rounded-xl border border-line p-3 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">{x.name}</p>
              <p className="text-xs text-fg-muted">
                {x.chair ? `Chair: ${x.chair} · ` : ""}
                {x.members.length ? x.members.join(", ") : "No members yet"}
              </p>
              {x.terms && <p className="text-xs text-fg-secondary mt-1 whitespace-pre-wrap">{x.terms}</p>}
            </div>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Remove committee" onClick={async () => { if (!confirm(`Remove ${x.name}?`)) return; await api(`/api/board/${x.id}?type=committee`, { method: "DELETE" }).catch((e) => toast.error(e.message)); onChanged(); }}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            className="field"
            value={c.kind}
            onChange={(e) => {
              const k = e.target.value as BoardCommittee["kind"];
              setC({ ...c, kind: k, name: k === "other" ? "" : COMMITTEE_KINDS.find(([v]) => v === k)![1].replace(/ \(.*\)$/, "") });
            }}
          >
            {COMMITTEE_KINDS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input className="field" placeholder="Committee name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
          <select className="field" value={c.chair} onChange={(e) => setC({ ...c, chair: e.target.value })}>
            <option value="">Chairperson…</option>
            {directors.filter((x) => x.active).map((x) => (
              <option key={x.id}>{x.name}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2 items-center text-xs text-fg-secondary">
            {directors.filter((x) => x.active).map((x) => (
              <label key={x.id} className="flex items-center gap-1">
                <input type="checkbox" checked={c.members.includes(x.name)} onChange={(e) => setC({ ...c, members: e.target.checked ? [...c.members, x.name] : c.members.filter((m) => m !== x.name) })} /> {x.name}
              </label>
            ))}
          </div>
          <textarea className="field sm:col-span-2" rows={2} placeholder="Terms of reference (optional)" value={c.terms} onChange={(e) => setC({ ...c, terms: e.target.value })} />
        </div>
        <button type="button" className="btn btn-primary btn-sm w-fit" disabled={c.name.trim().length < 2} onClick={() => save({ type: "committee", ...c }, () => setC({ name: "", kind: "audit", chair: "", members: [], terms: "" }))}>
          <Plus className="h-3.5 w-3.5" /> Add committee
        </button>
      </Section>
    </div>
  );
}
