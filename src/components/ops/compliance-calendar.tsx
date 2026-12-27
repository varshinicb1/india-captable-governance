"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, CheckCircle2, UserRoundCheck } from "lucide-react";
import type { CompanyTasksPayload } from "@/components/cacs/assign-dialog";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { CalendarRow } from "@/lib/books/dates";
import { CompanySwitcher } from "./company-switcher";
import { fmtDay } from "@/lib/format";

// The assign dialog only loads when someone opens it (keeps the Worker and first paint lean).
const AssignDialog = dynamic(() => import("@/components/cacs/assign-dialog"), { ssr: false });

const OPEN_TASK = new Set(["assigned", "invited", "hire_requested", "in_progress"]);

function taskLabel(t: CompanyTasksPayload["tasks"][number]): string {
  if (t.status === "invited") return `Invite sent to ${t.inviteName || t.inviteEmail}`;
  if (t.status === "hire_requested") return "Finding you a CA/CS";
  if (t.status === "in_progress") return `${t.assigneeName} is working on it`;
  return `With ${t.assigneeName || "your CA/CS"}`;
}

interface ComplianceCalendarProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialDeadlines: CalendarRow[];
  /** Said in place of the GST dates while the books' own aren't here. */
  gstNote?: string | null;
}

export function ComplianceCalendar({ activeCompany, companies, initialDeadlines, gstNote = null }: ComplianceCalendarProps) {
  const [deadlines, setDeadlines] = useState<CalendarRow[]>(initialDeadlines);
  const [filter, setFilter] = useState<"all" | "due_soon" | "upcoming" | "filed">("all");
  const isUs = activeCompany.jurisdiction === "US";
  const [cacs, setCacs] = useState<CompanyTasksPayload | null>(null);
  const [assigning, setAssigning] = useState<{ id: string; title: string; dueDate: string } | null | undefined>(undefined);

  const loadTasks = useCallback(async () => {
    const res = await fetch(`/api/cacs?view=company&company=${encodeURIComponent(activeCompany.id)}`).catch(() => null);
    if (res?.ok) setCacs((await res.json()) as CompanyTasksPayload);
  }, [activeCompany.id]);
  useEffect(() => {
    const t = setTimeout(() => void loadTasks(), 0);
    return () => clearTimeout(t);
  }, [loadTasks]);
  const taskFor = useMemo(() => {
    const m = new Map<string, CompanyTasksPayload["tasks"][number]>();
    for (const t of cacs?.tasks ?? []) if (t.deadlineId && OPEN_TASK.has(t.status)) m.set(t.deadlineId, t);
    return m;
  }, [cacs]);
  const requests = (cacs?.tasks ?? []).filter((t) => t.source === "request" && OPEN_TASK.has(t.status));

  const filtered = useMemo(() => {
    if (filter === "all") return deadlines;
    return deadlines.filter((d) => d.status === filter);
  }, [deadlines, filter]);

  const counts = useMemo(
    () => ({
      dueSoon: deadlines.filter((d) => d.status === "due_soon").length,
      upcoming: deadlines.filter((d) => d.status === "upcoming").length,
      filed: deadlines.filter((d) => d.status === "filed").length,
    }),
    [deadlines],
  );

  const handleMarkFiled = async (id: string) => {
    setDeadlines((prev) => prev.map((d) => (d.id === id ? { ...d, status: "filed" } : d)));
    const res = await fetch("/api/ops/calendar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "filed" }),
    });
    if (res.ok) {
      toast.success("Statutory filing marked complete & logged to SHA-256 Audit Ledger.");
    } else {
      toast.error("Failed to update filing status.");
    }
  };

  return (
    <div className="page space-y-10">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="page-title text-fg"
          >
            Deadlines
          </h1>
          <p className="text-xs text-fg-muted mt-0.5">
            {isUs ? "IRS, Delaware and payroll filings, soonest first." : "TDS, GST, PF, ROC and POSH filings, soonest first."}
          </p>
        </div>

        <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-xs shrink-0">
          {(
            [
              ["all", `All (${deadlines.length})`],
              ["due_soon", `Due soon (${counts.dueSoon})`],
              ["upcoming", `Upcoming (${counts.upcoming})`],
              ["filed", `Filed (${counts.filed})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                filter === key
                  ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                  : "text-fg-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line">
        <div className="p-4">
          <p className="text-xs font-medium text-fg-muted">Due soon</p>
          <p className="text-2xl font-semibold font-num text-due dark:text-due mt-1.5">{counts.dueSoon}</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-fg-muted">Upcoming</p>
          <p className="text-2xl font-semibold font-num text-fg mt-1.5">{counts.upcoming}</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-fg-muted">Filed</p>
          <p className="text-2xl font-semibold font-num text-accent mt-1.5">{counts.filed}</p>
        </div>
      </div>

      {/* Deadlines Table */}
      <section className="surface-card rounded-2xl p-4 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-brand shrink-0" aria-hidden />
          <h2 className="section-title text-fg">
            Filing schedule for {activeCompany.companyName}
          </h2>
        </div>

        {gstNote && <p role="status" className="text-[13px] text-fg-secondary">{gstNote}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b font-medium border-line text-xs text-fg-muted">
                <th className="py-2.5 pr-4 font-semibold">Filing</th>
                <th className="hidden md:table-cell py-2.5 px-3 font-semibold">Authority</th>
                <th className="hidden sm:table-cell py-2.5 px-3 font-semibold">Due date</th>
                <th className="hidden lg:table-cell py-2.5 px-3 font-semibold">If missed</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="py-3.5 pr-4 font-semibold text-fg">
                    {item.title}
                    {/* Phones: the hidden columns' key facts sit under the title. */}
                    <span className="mt-1 block font-normal text-fg-muted sm:hidden">
                      <span className="font-num text-fg">Due {fmtDay(item.dueDate)}</span> · {item.authority}
                    </span>
                  </td>
                  <td className="hidden md:table-cell py-3.5 px-3">
                    <p className="font-medium text-fg">{item.authority}</p>
                    <p className="text-xs text-fg-muted">{item.frequency}</p>
                  </td>
                  <td className="hidden sm:table-cell py-3.5 px-3 font-num font-medium whitespace-nowrap text-fg">
                    {fmtDay(item.dueDate)}
                  </td>
                  <td className="hidden lg:table-cell py-3.5 px-3 text-fg-muted max-w-xs">
                    {item.penaltyRisk && (
                      <span className="inline-flex items-start gap-1">
                        <AlertTriangle className="h-3 w-3 text-due shrink-0 mt-0.5" aria-hidden />
                        <span>{item.penaltyRisk}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                    {item.status === "filed" ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-pos/12 text-pos dark:text-pos px-2.5 py-1 text-xs font-semibold">
                        <CheckCircle2 className="h-3 w-3" />
                        Filed
                      </span>
                    ) : item.href ? (
                      <Link href={item.href} className="btn btn-secondary btn-sm">Review</Link>
                    ) : (
                      <span className="inline-flex flex-col items-end gap-1.5">
                        <span className="inline-flex items-center gap-2">
                          {cacs && !taskFor.has(item.id) && (
                            <button type="button" onClick={() => setAssigning({ id: item.id, title: item.title, dueDate: item.dueDate })} className="btn btn-ghost btn-sm">
                              Assign
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMarkFiled(item.id)}
                            className="btn btn-secondary btn-sm"
                          >
                            Mark filed
                          </button>
                        </span>
                        {taskFor.get(item.id) && (
                          <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                            <UserRoundCheck className="h-3.5 w-3.5" aria-hidden />
                            {taskLabel(taskFor.get(item.id)!)}
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {cacs && (
        <section className="surface-card rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-title text-fg">Your CA/CS</h2>
              <p className="text-xs text-fg-muted mt-0.5">
                {cacs.firms.length ? cacs.firms.map((f) => f.name).join(", ") : "Use Assign on any filing above to hand it to your CA/CS."}
              </p>
            </div>
            <button type="button" onClick={() => setAssigning(null)} className="text-sm font-medium text-fg underline underline-offset-4 cursor-pointer">
              Ask for something not on the calendar
            </button>
          </div>
          {requests.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {requests.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-fg">{t.title}</span>
                  <span className="text-xs text-fg-muted">{taskLabel(t)}{t.dueDate ? ` · by ${fmtDay(t.dueDate)}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {cacs && assigning !== undefined && (
        <AssignDialog
          open
          onOpenChange={(v) => {
            if (!v) setAssigning(undefined);
          }}
          companyId={cacs.companyId}
          item={assigning}
          firms={cacs.firms}
          onDone={() => void loadTasks()}
        />
      )}
    </div>
  );
}
