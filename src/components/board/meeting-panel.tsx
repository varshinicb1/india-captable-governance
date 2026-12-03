"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, BookLock, ClipboardList, Copy, FileSignature, ListChecks, Plus, Save, Send, Trash2, Users, Video } from "lucide-react";
import { toast } from "sonner";
import type { ActionItem, BoardCommittee, BoardDirector, MeetingDetail } from "@/lib/board/store";
import type { MeetingChecks } from "@/lib/board/checks";
import type { EnvelopeRecord, VersionRecord } from "@/lib/esign/store";
import { RULE_LABEL } from "@/lib/esign/labels";
import { attendanceSheet, minutesDraft, type DraftCompany } from "@/lib/board/drafts";
import type { AttendanceMode } from "@/lib/board/rules";
import type { ComposePreset } from "./compose-dialog";
import { api, CheckRow, copy, fmtDate, fmtDateTime, Redline, Section, StatusChip } from "./shared";

interface Data {
  meeting: MeetingDetail;
  checks: MeetingChecks;
  directors: BoardDirector[];
  committees: BoardCommittee[];
  actions: ActionItem[];
  envelopes: EnvelopeRecord[];
  versions: VersionRecord[];
}

type Att = { directorId: string | null; name: string; capacity: string; mode: AttendanceMode; interested: boolean; shares: string };
const KIND_LABEL = { board: "Board meeting", committee: "Committee meeting", agm: "Annual general meeting", egm: "Extraordinary general meeting" } as const;

export function MeetingPanel({
  id,
  company,
  onBack,
  onOpenEnvelope,
  onCompose,
  onChanged,
}: {
  id: string;
  company: DraftCompany;
  onBack: () => void;
  onOpenEnvelope: (id: string) => void;
  onCompose: (p: ComposePreset) => void;
  onChanged: () => void;
}) {
  const [d, setD] = useState<Data | null>(null);
  const [form, setForm] = useState<Partial<MeetingDetail> & { agendaText?: string }>({});
  const [att, setAtt] = useState<Att[]>([]);
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [cmp, setCmp] = useState<number | null>(null);
  const [chair, setChair] = useState({ name: "", email: "" });
  const [newAction, setNewAction] = useState({ title: "", owner: "", dueDate: "" });

  const apply = useCallback((data: Data) => {
    setD(data);
    setForm({ ...data.meeting, agendaText: data.meeting.agenda.join("\n") });
    setAtt(data.meeting.attendance.map((a) => ({ ...a, shares: a.shares == null ? "" : String(a.shares) })));
    setMinutes(data.meeting.minutesText);
    const chairDir = data.directors.find((x) => x.name === data.meeting.chairperson);
    setChair({ name: data.meeting.chairperson, email: chairDir?.email ?? "" });
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await api<Data>(`/api/board/${id}?type=meeting`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the meeting.");
    }
  }, [id, apply]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const patch = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      const r = await api<Data & { envelopeId?: string; added?: number }>(`/api/board/${id}?type=meeting`, { method: "PATCH", body });
      if (r.meeting) apply(r);
      else await load();
      if (ok) toast.success(ok);
      onChanged();
      return r;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (!d) return <div className="skeleton h-64 rounded-2xl" />;
  const m = d.meeting;
  const general = m.kind === "agm" || m.kind === "egm";
  const locked = d.checks.minutes.locked;
  const presentNames = (modes: AttendanceMode[]) => att.filter((a) => modes.includes(a.mode)).map((a) => `${a.name}${a.capacity !== "Director" && a.capacity !== "Member" ? ` (${a.capacity})` : ""}`);

  const fillFromDirectors = () => {
    const existing = new Set(att.map((a) => a.directorId).filter(Boolean));
    const add = d.directors.filter((x) => x.active && !existing.has(x.id)).map((x) => ({ directorId: x.id, name: x.name, capacity: "Director", mode: (m.mode === "video" ? "video" : "in_person") as AttendanceMode, interested: false, shares: "" }));
    if (!add.length) toast.message("Add directors on the Directors tab first.");
    setAtt([...att, ...add]);
  };

  const template = () =>
    minutesDraft({
      company,
      kind: m.kind,
      serial: m.serial || "",
      date: m.date,
      time: m.startTime,
      venue: m.venue,
      mode: m.mode,
      chairperson: m.chairperson,
      present: presentNames(["in_person"]),
      byVideo: presentNames(["video"]),
      leave: presentNames(["leave"]),
      invitees: [],
      agenda: m.agenda,
    });

  return (
    <div className="space-y-6">
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> All meetings
      </button>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-fg">{m.title}</h2>
          <StatusChip status={m.status} />
        </div>
        <p className="text-sm text-fg-secondary">
          {KIND_LABEL[m.kind]} · {fmtDate(m.date)}
          {m.startTime ? ` at ${m.startTime}` : ""} · {m.mode === "video" ? "Video" : m.mode === "hybrid" ? "Hybrid" : "In person"}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Checks">
          <div className="space-y-3">
            <CheckRow {...d.checks.quorum} />
            <CheckRow {...d.checks.notice} />
            {d.checks.video && <CheckRow {...d.checks.video} />}
            <CheckRow
              ok={!d.checks.minutes.overdue}
              label={m.minutesStatus === "signed" ? "Minutes signed" : m.minutesStatus === "final" ? "Minutes in the minute book" : d.checks.minutes.overdue ? "Minutes overdue" : "Minutes timeline"}
              detail={`Draft to directors by ${fmtDate(d.checks.minutes.draftDue)}, signed by ${fmtDate(d.checks.minutes.signDue)} (Sec 118, SS-1).`}
            />
          </div>
        </Section>

        <Section title="Details" action={<button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => patch({ action: "details", ...form, agenda: (form.agendaText ?? "").split("\n").map((s) => s.trim()).filter(Boolean) }, "Saved.")}><Save className="h-3.5 w-3.5" /> Save</button>}>
          <div className="grid grid-cols-2 gap-3">
            <L label="Title" span>
              <input className="field" value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </L>
            <L label="Date">
              <input className="field font-num" type="date" value={form.date ?? ""} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </L>
            <L label="Time">
              <input className="field font-num" type="time" value={form.startTime ?? ""} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </L>
            <L label="Serial (e.g. 12th)">
              <input className="field" value={form.serial ?? ""} onChange={(e) => setForm({ ...form, serial: e.target.value })} />
            </L>
            <L label="Chairperson">
              <input className="field" value={form.chairperson ?? ""} list="board-directors" onChange={(e) => setForm({ ...form, chairperson: e.target.value })} />
              <datalist id="board-directors">
                {d.directors.map((x) => (
                  <option key={x.id} value={x.name} />
                ))}
              </datalist>
            </L>
            <L label="Where">
              <select className="field" value={form.mode ?? "in_person"} onChange={(e) => setForm({ ...form, mode: e.target.value as MeetingDetail["mode"] })}>
                <option value="in_person">In person</option>
                <option value="video">Video conference</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </L>
            <L label="Venue">
              <input className="field" value={form.venue ?? ""} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
            </L>
            {form.mode !== "in_person" && (
              <>
                <L label="Video link (https)" span>
                  <input className="field" type="url" placeholder="https://meet.google.com/…" value={form.videoLink ?? ""} onChange={(e) => setForm({ ...form, videoLink: e.target.value })} />
                </L>
                <L label="Where the recording is kept" span>
                  <input className="field" placeholder="e.g. Company Google Drive › Board › 2026" value={form.recordingLocation ?? ""} onChange={(e) => setForm({ ...form, recordingLocation: e.target.value })} />
                </L>
              </>
            )}
            <L label="Notice sent on">
              <input className="field font-num" type="date" value={form.noticeDate ?? ""} onChange={(e) => setForm({ ...form, noticeDate: e.target.value || null })} />
            </L>
            <div className="space-y-1.5 text-xs text-fg-secondary self-end">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={Boolean(form.noticeByPost)} onChange={(e) => setForm({ ...form, noticeByPost: e.target.checked })} /> Sent by post
              </label>
              {general && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={Boolean(form.shorterNoticeConsent)} onChange={(e) => setForm({ ...form, shorterNoticeConsent: e.target.checked })} /> Shorter-notice consent received
                </label>
              )}
            </div>
            {m.kind === "committee" && (
              <L label="Committee" span>
                <select className="field" value={form.committeeId ?? ""} onChange={(e) => setForm({ ...form, committeeId: e.target.value || null })}>
                  {d.committees.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </L>
            )}
            <L label="Agenda (one item per line)" span>
              <textarea className="field" rows={4} value={form.agendaText ?? ""} onChange={(e) => setForm({ ...form, agendaText: e.target.value })} />
            </L>
          </div>
          {m.videoLink && (
            <a href={m.videoLink} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm w-fit">
              <Video className="h-3.5 w-3.5" /> Join video meeting
            </a>
          )}
        </Section>
      </div>

      <Section
        title="Attendance register"
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={fillFromDirectors}>
              <Users className="h-3.5 w-3.5" /> Add all directors
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => copy(attendanceSheet(company, m.title, m.date, att.map((a) => ({ name: a.name, capacity: a.capacity, shares: a.shares ? Number(a.shares) : undefined })))).then(() => toast.success("Attendance sheet copied."))}
            >
              <Copy className="h-3.5 w-3.5" /> Copy sheet
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => patch({ action: "attendance", rows: att }, "Attendance saved and quorum checked.")}>
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        }
      >
        <div className="space-y-2">
          {att.map((a, i) => (
            <div key={i} className="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr_auto_auto_auto] gap-2 items-center">
              <input className="field col-span-2 sm:col-span-1" value={a.name} placeholder="Name" onChange={(e) => setAtt(att.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <select className="field" value={a.capacity} onChange={(e) => setAtt(att.map((x, j) => (j === i ? { ...x, capacity: e.target.value } : x)))}>
                {(general ? ["Member", "Proxy", "Authorised representative", "Director", "Auditor", "Company Secretary"] : ["Director", "Invitee", "Company Secretary", "Auditor"]).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select className="field" value={a.mode} onChange={(e) => setAtt(att.map((x, j) => (j === i ? { ...x, mode: e.target.value as AttendanceMode } : x)))}>
                <option value="in_person">Present</option>
                <option value="video">By video</option>
                <option value="leave">Leave of absence</option>
                <option value="absent">Absent</option>
              </select>
              {general ? (
                <input className="field w-28 font-num" type="number" min={0} placeholder="Shares" value={a.shares} onChange={(e) => setAtt(att.map((x, j) => (j === i ? { ...x, shares: e.target.value } : x)))} />
              ) : (
                <label className="flex items-center gap-1.5 text-xs text-fg-secondary whitespace-nowrap" title="Interested directors are not counted for quorum (Sec 174, Sec 184)">
                  <input type="checkbox" checked={a.interested} onChange={(e) => setAtt(att.map((x, j) => (j === i ? { ...x, interested: e.target.checked } : x)))} /> Interested
                </label>
              )}
              <span />
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Remove" onClick={() => setAtt(att.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAtt([...att, { directorId: null, name: "", capacity: general ? "Member" : "Invitee", mode: "in_person", interested: false, shares: "" }])}>
            <Plus className="h-3.5 w-3.5" /> Add person
          </button>
        </div>
      </Section>

      <Section
        title="Minutes"
        action={
          <span className="text-xs text-fg-muted">
            {m.minutesStatus === "signed"
              ? `Signed by ${m.minutesSignedBy} on ${fmtDateTime(m.minutesSignedAt)}`
              : m.minutesStatus === "final"
                ? `Minute book (${m.minutesBook}) pages ${m.minutesPageFrom}–${m.minutesPageTo}`
                : m.minutesStatus === "circulated"
                  ? `Draft circulated ${fmtDateTime(m.minutesCirculatedAt)}`
                  : locked
                    ? "Locked (30 days passed)"
                    : "Draft"}
          </span>
        }
      >
        {!locked && !minutes && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMinutes(template())}>
            <ClipboardList className="h-3.5 w-3.5" /> Start from SS-1 template
          </button>
        )}
        <textarea className="field font-mono text-[13px]" rows={16} value={minutes} readOnly={locked} onChange={(e) => setMinutes(e.target.value)} placeholder="Write the minutes. Lines starting with ACTION: become action items, e.g. ACTION: File PAS-3 @Priya by 2026-12-20" />
        {m.minutesHash && <p className="font-mono text-[11px] text-fg-muted break-all">Fingerprint (SHA-256) {m.minutesHash}</p>}
        <div className="flex flex-wrap gap-2">
          {!locked && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => patch({ action: "minutes_save", text: minutes }, "Minutes saved.")}>
                <Save className="h-3.5 w-3.5" /> Save draft
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => patch({ action: "minutes_circulate", text: minutes }, "Marked as circulated. Directors have 7 days to comment.")}>
                <Send className="h-3.5 w-3.5" /> Mark circulated to directors
              </button>
            </>
          )}
          {(m.minutesStatus === "draft" || m.minutesStatus === "circulated") && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || minutes !== m.minutesText}
              title={minutes !== m.minutesText ? "Save first" : undefined}
              onClick={() => confirm("Enter these minutes in the minute book? The text is then locked and gets page numbers.") && patch({ action: "minutes_finalise" }, "Entered in the minute book.")}
            >
              <BookLock className="h-3.5 w-3.5" /> Enter in minute book
            </button>
          )}
          {m.minutesText && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => { const r = await patch({ action: "extract_actions" }); if (r) toast.success(`${r.added ?? 0} action item(s) added.`); }}>
              <ListChecks className="h-3.5 w-3.5" /> Make action items
            </button>
          )}
        </div>
        {m.minutesStatus === "final" && !m.minutesEnvelopeId && (
          <div className="rounded-xl border border-line p-4 space-y-2">
            <p className="text-sm font-medium text-fg">Send to the chairperson to sign</p>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.3fr_auto] gap-2">
              <input className="field" placeholder="Chairperson" value={chair.name} onChange={(e) => setChair({ ...chair, name: e.target.value })} />
              <input className="field" type="email" placeholder="Email" value={chair.email} onChange={(e) => setChair({ ...chair, email: e.target.value })} />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={async () => {
                  const r = await patch({ action: "minutes_sign", ...chair });
                  if (r?.envelopeId) onOpenEnvelope(r.envelopeId);
                }}
              >
                <FileSignature className="h-3.5 w-3.5" /> Prepare
              </button>
            </div>
            <p className="text-xs text-fg-muted">For the statutory minute book, the chairperson should also initial each printed page and sign the last one, or sign the electronic book with a DSC.</p>
          </div>
        )}
        {m.minutesEnvelopeId && (
          <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => onOpenEnvelope(m.minutesEnvelopeId!)}>
            <FileSignature className="h-3.5 w-3.5" /> Chairperson&apos;s signature
          </button>
        )}
        {d.versions.length > 1 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-fg-secondary">Compare versions</p>
            <div className="flex flex-wrap gap-2">
              {d.versions.slice(1).map((v, i) => (
                <button key={v.version} type="button" className={`btn btn-sm ${cmp === i + 1 ? "btn-primary" : "btn-secondary"}`} onClick={() => setCmp(i + 1)} title={v.note}>
                  v{v.version - 1} → v{v.version}
                </button>
              ))}
            </div>
            {cmp != null && <Redline before={d.versions[cmp - 1]!.body} after={d.versions[cmp]!.body} />}
          </div>
        )}
      </Section>

      <Section
        title="Resolutions and approvals"
        action={
          <div className="flex flex-wrap gap-2">
            {general ? (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCompose({ rule: "consent_95", meetingId: m.id, title: `Consent to shorter notice: ${m.title}`, body: `We, the undersigned members of ${company.companyName}, holding not less than 95% of the voting power, consent to the ${m.title} on ${fmtDate(m.date)} being called at shorter notice than 21 clear days (Section 101(1) of the Companies Act, 2013).` })}>
                  Shorter-notice consent
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCompose({ rule: "special", meetingId: m.id, kind: "members_resolution" })}>
                  Members&apos; vote
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCompose({ rule: "sec175", meetingId: m.id })}>
                Circulate a resolution
              </button>
            )}
          </div>
        }
      >
        {d.envelopes.length === 0 ? (
          <p className="text-sm text-fg-muted">Nothing sent for this meeting yet.</p>
        ) : (
          <div className="divide-y divide-line">
            {d.envelopes.map((e) => (
              <button key={e.id} type="button" className="w-full text-left py-2.5 flex items-center justify-between gap-3 cursor-pointer" onClick={() => onOpenEnvelope(e.id)}>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-fg truncate">{e.title}</span>
                  <span className="block text-xs text-fg-muted">{RULE_LABEL[e.rule]}</span>
                </span>
                <StatusChip status={e.status} />
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Action items">
        <div className="space-y-2">
          {d.actions.map((a) => (
            <div key={a.id} className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                aria-label="Done"
                checked={a.status === "done"}
                onChange={async (e) => {
                  await api(`/api/board/${a.id}?type=action`, { method: "PATCH", body: { status: e.target.checked ? "done" : "open" } });
                  await load();
                  onChanged();
                }}
              />
              <span className={`flex-1 min-w-0 ${a.status === "done" ? "line-through text-fg-muted" : "text-fg"}`}>{a.title}</span>
              <span className="text-xs text-fg-muted shrink-0">
                {a.owner || "Unassigned"}
                {a.dueDate ? ` · ${fmtDate(a.dueDate)}` : ""}
              </span>
            </div>
          ))}
          <div className="grid grid-cols-1 sm:grid-cols-[1.6fr_1fr_auto_auto] gap-2 pt-2">
            <input className="field" placeholder="New action" value={newAction.title} onChange={(e) => setNewAction({ ...newAction, title: e.target.value })} />
            <input className="field" placeholder="Owner" value={newAction.owner} onChange={(e) => setNewAction({ ...newAction, owner: e.target.value })} />
            <input className="field font-num" type="date" value={newAction.dueDate} onChange={(e) => setNewAction({ ...newAction, dueDate: e.target.value })} />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={newAction.title.trim().length < 3}
              onClick={async () => {
                try {
                  await api("/api/board", { body: { companyId: m.companyId, type: "action", meetingId: m.id, ...newAction } });
                  setNewAction({ title: "", owner: "", dueDate: "" });
                  await load();
                  onChanged();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not add.");
                }
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>
      </Section>
    </div>
  );
}

function L({ label, span, children }: { label: string; span?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block min-w-0 space-y-1.5 ${span ? "col-span-2" : "col-span-2 sm:col-span-1"}`}>
      <span className="block text-[13px] font-medium text-fg-secondary">{label}</span>
      {children}
    </label>
  );
}

