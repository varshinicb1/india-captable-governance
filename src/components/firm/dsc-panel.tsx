"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/primitives";
import { nextKycDue } from "@/lib/filings/secretarial";
import { daysBetween } from "@/lib/firm/workspace";
import { fmtDate, todayIso, type Overview } from "./shared";

type Filter = "soon" | "all";
const WINDOW = 60;

/** Every active director across the firm's clients, with DSC expiry and the next DIR-3 KYC date, soonest first. */
export function DscPanel({ data }: { data: Overview }) {
  const [filter, setFilter] = useState<Filter>("soon");
  const today = todayIso();
  const client = useMemo(() => new Map(data.clients.map((c) => [c.id, c])), [data.clients]);

  const rows = useMemo(() => {
    return data.directors
      .map((d) => {
        const kycDue = d.kycLastFiled ? nextKycDue(d.kycLastFiled) : null;
        const dscLeft = d.dscExpiry ? daysBetween(today, d.dscExpiry) : null;
        const kycLeft = kycDue ? daysBetween(today, kycDue) : null;
        const soonest = Math.min(dscLeft ?? Infinity, kycLeft ?? Infinity);
        return { d, kycDue, dscLeft, kycLeft, soonest, missing: !d.dscExpiry || !d.kycLastFiled };
      })
      .filter((r) => filter === "all" || r.soonest <= WINDOW || r.missing)
      .sort((a, b) => a.soonest - b.soonest || a.d.name.localeCompare(b.d.name));
  }, [data.directors, filter, today]);

  if (data.directors.length === 0) {
    return (
      <Card className="p-8 text-center space-y-2">
        <p className="section-title">No directors recorded yet</p>
        <p className="text-sm text-fg-muted">
          Add each client&rsquo;s directors with their DSC expiry and last DIR-3 KYC date on the client&rsquo;s secretarial desk. They show up here, soonest first.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-full p-0.5 bg-surface-subtle border border-line" role="tablist">
        {(
          [
            ["soon", `Due in ${WINDOW} days or missing`],
            ["all", "All directors"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${filter === id ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <Card className="p-0 overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-fg-muted">Nothing expires in the next {WINDOW} days.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-fg-muted border-b border-line">
                <th className="px-4 py-2.5 font-medium">Director</th>
                <th className="px-3 py-2.5 font-medium">Client</th>
                <th className="px-3 py-2.5 font-medium">DSC expires</th>
                <th className="px-3 py-2.5 font-medium">Next DIR-3 KYC</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ d, kycDue, dscLeft, kycLeft }, i) => {
                const c = client.get(d.startupId);
                return (
                  <tr key={`${d.startupId}-${d.din ?? d.name}-${i}`} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <span className="text-fg">{d.name}</span>
                      <span className="block text-xs text-fg-muted font-num">{d.din ? `DIN ${d.din}` : "No DIN"}</span>
                    </td>
                    <td className="px-3 py-3">{c?.name ?? "—"}</td>
                    <td className="px-3 py-3">
                      <When date={d.dscExpiry} left={dscLeft} missing="Not recorded" lateLabel="Expired" />
                    </td>
                    <td className="px-3 py-3">
                      <When date={kycDue} left={kycLeft} missing="Last filing not recorded" lateLabel="Overdue: DIN at risk" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c && (
                        <Link href={`/filings/${c.slug}`} className="text-xs font-medium text-fg-secondary hover:text-fg whitespace-nowrap">
                          Update →
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-fg-muted">
        A director whose DIR-3 KYC is late has their DIN deactivated until it is filed with a ₹5,000 fee. An expired DSC blocks every MCA filing that director signs.
      </p>
    </div>
  );
}

function When({ date, left, missing, lateLabel }: { date: string | null; left: number | null; missing: string; lateLabel: string }) {
  if (!date || left === null) return <span className="text-due text-xs">{missing}</span>;
  const cls = left < 0 ? "text-late font-semibold" : left <= 30 ? "text-due font-semibold" : "text-fg";
  return (
    <span className={cls}>
      {fmtDate(date)}
      <span className="block text-xs font-normal text-fg-muted">{left < 0 ? lateLabel : left === 0 ? "Today" : `In ${left} day${left === 1 ? "" : "s"}`}</span>
    </span>
  );
}
