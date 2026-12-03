"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, Copy, FileText } from "lucide-react";
import { toast } from "sonner";
import { agmTimeline } from "@/lib/board/rules";
import { agmNoticeDraft, directorsReportOutline, type DraftCompany } from "@/lib/board/drafts";
import type { ComposePreset } from "./compose-dialog";
import { api, copy, fmtDate, Section, today } from "./shared";

function defaultFyEnd(): string {
  const now = new Date();
  const y = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}-03-31`;
}

export function AgmPlanner({ companyId, company, onCreated, onCompose }: { companyId: string; company: DraftCompany; onCreated: (id: string) => void; onCompose: (p: ComposePreset) => void }) {
  const [fyEnd, setFyEnd] = useState(defaultFyEnd);
  const [firstAgm, setFirstAgm] = useState(false);
  const [lastAgm, setLastAgm] = useState("");
  const [planned, setPlanned] = useState("");
  const [time, setTime] = useState("11:00");
  const [venue, setVenue] = useState(company.registeredAddress);
  const [byVideo, setByVideo] = useState(false);
  const [appointAuditor, setAppointAuditor] = useState(false);
  const [agmNumber, setAgmNumber] = useState("");
  const [busy, setBusy] = useState(false);

  const plan = useMemo(() => agmTimeline(fyEnd, { firstAgm, lastAgmDate: lastAgm || null, plannedDate: planned || null }), [fyEnd, firstAgm, lastAgm, planned]);
  const notice = agmNoticeDraft(company, { agmNumber: agmNumber || "[nth]", date: plan.agmDate, time, venue, fyEnd, appointAuditor, byVideo });
  const t = today();

  return (
    <div className="space-y-4">
      <Section title="AGM planner">
        <p className="text-sm text-fg-secondary">Every company holds its AGM within six months of the year end (by 30 September for a March year end), and within 15 months of the last one. Enter your dates to get the full timeline and the drafts.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <F label="Financial year ended">
            <input className="field font-num" type="date" value={fyEnd} onChange={(e) => setFyEnd(e.target.value)} />
          </F>
          <F label="Last AGM held on">
            <input className="field font-num" type="date" value={lastAgm} disabled={firstAgm} onChange={(e) => setLastAgm(e.target.value)} />
          </F>
          <F label="Planned AGM date">
            <input className="field font-num" type="date" value={planned} onChange={(e) => setPlanned(e.target.value)} />
          </F>
          <F label="Which AGM (e.g. 3rd)">
            <input className="field" value={agmNumber} onChange={(e) => setAgmNumber(e.target.value)} />
          </F>
          <F label="Time">
            <input className="field font-num" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </F>
          <F label="Venue" wide>
            <input className="field" value={venue} onChange={(e) => setVenue(e.target.value)} />
          </F>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-fg-secondary">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={firstAgm} onChange={(e) => setFirstAgm(e.target.checked)} /> This is the first AGM (9 months allowed)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={byVideo} onChange={(e) => setByVideo(e.target.checked)} /> Held by video
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={appointAuditor} onChange={(e) => setAppointAuditor(e.target.checked)} /> Auditor appointment is due
          </label>
        </div>
        {planned && planned > plan.deadline && <p className="text-sm text-late">The planned date is after the statutory deadline of {fmtDate(plan.deadline)}. Hold the AGM by then; an extension needs the Registrar&apos;s approval.</p>}
      </Section>

      <Section title={`Timeline · AGM by ${fmtDate(plan.deadline)}`}>
        <ol className="space-y-3">
          {plan.steps.map((s) => (
            <li key={s.key} className="flex gap-3">
              <span className={`mt-0.5 font-num text-xs w-24 shrink-0 ${s.due < t ? "text-late" : "text-fg-muted"}`}>{fmtDate(s.due)}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{s.title}</span>
                <span className="block text-xs text-fg-muted">{s.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const { id } = await api<{ id: string }>("/api/board", {
                  body: {
                    companyId,
                    type: "meeting",
                    kind: "agm",
                    title: `${agmNumber ? `${agmNumber} ` : ""}Annual General Meeting`,
                    date: plan.agmDate,
                    agenda: ["Adoption of audited financial statements", ...(appointAuditor ? ["Appointment of statutory auditor"] : [])],
                  },
                });
                await api(`/api/board/${id}?type=meeting`, { method: "PATCH", body: { action: "details", startTime: time, venue, mode: byVideo ? "video" : "in_person", serial: agmNumber } });
                toast.success("AGM added to your meetings.");
                onCreated(id);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not create the AGM.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <CalendarPlus className="h-3.5 w-3.5" /> Add AGM to meetings
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(notice).then(() => toast.success("AGM notice copied."))}>
            <Copy className="h-3.5 w-3.5" /> Copy notice
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(directorsReportOutline(company, fyEnd)).then(() => toast.success("Board's report outline copied."))}>
            <FileText className="h-3.5 w-3.5" /> Copy board&apos;s report outline
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCompose({ rule: "consent_95", kind: "members_resolution", title: "Consent to shorter notice for the AGM", body: `We, the undersigned members of ${company.companyName}, holding not less than 95% of the voting power, consent to the Annual General Meeting on ${fmtDate(plan.agmDate)} being called at shorter notice than 21 clear days (Section 101(1) of the Companies Act, 2013).` })}>
            Get shorter-notice consent
          </button>
        </div>
      </Section>

      <Section title="Notice preview">
        <pre className="whitespace-pre-wrap break-words font-[inherit] text-sm leading-relaxed text-fg max-h-[50vh] overflow-y-auto">{notice}</pre>
      </Section>
    </div>
  );
}

function F({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block min-w-0 space-y-1.5 ${wide ? "col-span-2 sm:col-span-3" : ""}`}>
      <span className="block text-[13px] font-medium text-fg-secondary">{label}</span>
      {children}
    </label>
  );
}
