"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, CheckCircle2 } from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import { CompanySwitcher } from "./company-switcher";

interface ComplianceCalendarProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialDeadlines: OpsComplianceItem[];
}

export function ComplianceCalendar({ activeCompany, companies, initialDeadlines }: ComplianceCalendarProps) {
  const [deadlines, setDeadlines] = useState<OpsComplianceItem[]>(initialDeadlines);
  const [filter, setFilter] = useState<"all" | "due_soon" | "upcoming" | "filed">("all");
  const isUs = activeCompany.jurisdiction === "US";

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
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            {isUs ? "US Federal & Delaware Compliance Calendar" : "India Statutory Compliance Calendar"}
          </h1>
          <p className="text-xs text-[#6f7a74] mt-0.5">
            {isUs
              ? "Tracks IRS §83(b) 30-day windows, Delaware Franchise Tax, Form 1120, W-2/1099-NEC, Form 941 & 409A refreshes."
              : "Tracks monthly TDS (7th), GSTR-1 (11th), EPF (15th), GSTR-3B & PT (20th), ROC AOC-4/MGT-7 & POSH annual filings."}
          </p>
        </div>

        <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-xs shrink-0">
          {(
            [
              ["all", `All (${deadlines.length})`],
              ["due_soon", `Due Soon (${counts.dueSoon})`],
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
                  ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                  : "text-[#6f7a74]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Action Required (Due Soon)</p>
          <p className="text-2xl font-semibold font-num text-amber-700 dark:text-amber-400 mt-1.5">{counts.dueSoon}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Upcoming Scheduled</p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-1.5">{counts.upcoming}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Filed &amp; Audited</p>
          <p className="text-2xl font-semibold font-num text-[#047857] dark:text-[#10b981] mt-1.5">{counts.filed}</p>
        </div>
      </div>

      {/* Deadlines Table */}
      <section className="surface-card rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-[#047857]" />
          <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
            Statutory Filing Schedule — {activeCompany.companyName}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                <th className="py-2.5 pr-4 font-semibold">Filing / Obligation</th>
                <th className="py-2.5 px-3 font-semibold">Authority &amp; Cadence</th>
                <th className="py-2.5 px-3 font-semibold">Due Date</th>
                <th className="py-2.5 px-3 font-semibold">Non-Compliance Risk</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="py-3.5 pr-4 font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                    {item.title}
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-medium text-[#0f1b16] dark:text-[#fafafa]">{item.authority}</p>
                    <p className="text-[10.5px] text-[#6f7a74]">{item.frequency}</p>
                  </td>
                  <td className="py-3.5 px-3 font-num font-medium whitespace-nowrap text-[#0f1b16] dark:text-[#fafafa]">
                    {item.dueDate}
                  </td>
                  <td className="py-3.5 px-3 text-[#6f7a74] max-w-xs">
                    <span className="inline-flex items-start gap-1">
                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0 mt-0.5" />
                      <span>{item.penaltyRisk}</span>
                    </span>
                  </td>
                  <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                    {item.status === "filed" ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 text-[11px] font-semibold">
                        <CheckCircle2 className="h-3 w-3" />
                        Filed
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleMarkFiled(item.id)}
                        className="rounded-md border border-[#e4e4e7] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:bg-[#f4f4f5] dark:hover:bg-white/[0.06] text-[#09090b] dark:text-[#fafafa] px-2.5 py-1 text-[11px] font-medium transition cursor-pointer"
                      >
                        Mark filed
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
