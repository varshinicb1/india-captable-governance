"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Circle, Download, FileDown, OctagonAlert, Printer } from "lucide-react";
import { fmtDate, packTableCsv, renderPackText, type FilingCompany, type FilingPack, type PackStatus, type Urgency } from "@/lib/filings/packs";
import { Badge, Button, Card, Input, cn } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/RiveAsset";
import { logGeneratedDocument } from "@/lib/audit/client";

export interface PackItem {
  company: FilingCompany & { slug: string };
  pack: FilingPack;
}

const URGENCY: Record<Urgency, { label: (p: FilingPack) => string; tone: "rose" | "amber" | "neutral" | "emerald" }> = {
  blocked: { label: () => "Action needed", tone: "rose" },
  overdue: { label: (p) => `${Math.abs(p.daysLeft ?? 0)} day${Math.abs(p.daysLeft ?? 0) === 1 ? "" : "s"} overdue`, tone: "rose" },
  due_soon: { label: (p) => (p.daysLeft === 0 ? "Due today" : `Due in ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"}`), tone: "amber" },
  upcoming: { label: (p) => (p.daysLeft === null ? "No fixed date" : `Due in ${p.daysLeft} days`), tone: "neutral" },
  done: { label: () => "Filed", tone: "emerald" },
};

const STATUS_LABEL: Record<PackStatus, string> = { to_prepare: "To prepare", prepared: "Prepared", filed: "Filed" };

/** Records the filing pack on the audit trail, then saves it. */
async function download(startupSlug: string, title: string, name: string, text: string, type = "text/markdown") {
  try {
    await logGeneratedDocument({ kind: "filing_pack", title, format: type === "text/csv" ? "csv" : "md", startupSlug, content: text });
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Download stopped.");
    return;
  }
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function PackList({
  items,
  showCompany = false,
  initialOpen,
  onChanged,
  emptyText,
}: {
  items: PackItem[];
  showCompany?: boolean;
  initialOpen?: string | null;
  onChanged?: () => Promise<void> | void;
  emptyText?: string;
}) {
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState kind="documents" title="Nothing to file right now">
          {emptyText ?? "Packs appear here as soon as an allotment, transfer or capital change needs a form."}
        </EmptyState>
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden divide-y divide-line">
      {items.map(({ company, pack }) => {
        const id = `${company.slug}|${pack.key}`;
        const isOpen = open === id;
        const u = URGENCY[pack.urgency];
        const errors = pack.checks.filter((c) => c.level === "error").length;
        const warnings = pack.checks.filter((c) => c.level === "warning").length;
        return (
          <div key={id}>
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : id)}
              aria-expanded={isOpen}
              className="w-full text-left px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-fg/[0.02] cursor-pointer transition-colors duration-100"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {isOpen ? <ChevronDown className="h-4 w-4 text-fg-muted shrink-0" /> : <ChevronRight className="h-4 w-4 text-fg-muted shrink-0" />}
                <span className="w-[68px] shrink-0">
                  <Badge tone={pack.authority === "RBI" ? "violet" : "blue"}>{pack.form}</Badge>
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-fg truncate">{pack.title}</p>
                  <p className="text-xs text-fg-muted truncate">
                    {showCompany && <span className="text-fg-secondary">{company.name} · </span>}
                    {pack.purpose}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                {errors > 0 && pack.status !== "filed" && (
                  <span className="inline-flex items-center gap-1 text-xs text-late dark:text-late">
                    <OctagonAlert className="h-3.5 w-3.5" />
                    {errors}
                  </span>
                )}
                {warnings > 0 && pack.status !== "filed" && (
                  <span className="inline-flex items-center gap-1 text-xs text-due dark:text-due">
                    <CircleAlert className="h-3.5 w-3.5" />
                    {warnings}
                  </span>
                )}
                <Badge tone="neutral">{STATUS_LABEL[pack.status]}</Badge>
                <Badge tone={u.tone}>{u.label(pack)}</Badge>
              </div>
            </button>
            {isOpen && <PackDetail company={company} pack={pack} showCompany={showCompany} onChanged={onChanged} />}
          </div>
        );
      })}
    </Card>
  );
}

function PackDetail({
  company,
  pack,
  showCompany,
  onChanged,
}: {
  company: FilingCompany & { slug: string };
  pack: FilingPack;
  showCompany: boolean;
  onChanged?: () => Promise<void> | void;
}) {
  const [srn, setSrn] = useState(pack.srn ?? "");
  const [filedOn, setFiledOn] = useState(pack.filedOn ?? new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const fileBase = `${company.slug}-${pack.key.replace(/[^a-zA-Z0-9-]+/g, "-")}`;

  const setStatus = async (status: PackStatus) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/startups/${company.slug}/filings`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ packKey: pack.key, form: pack.form, status, srn: srn || null, filedOn: status === "filed" ? filedOn : null }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Couldn't update");
      await onChanged?.();
      toast.success(status === "filed" ? `${pack.form} marked filed.` : status === "prepared" ? `${pack.form} marked prepared.` : `${pack.form} reopened.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update");
    } finally {
      setSaving(false);
    }
  };

  const csv = packTableCsv(pack);
  return (
    <div className="px-5 sm:px-6 pb-6 pt-1 space-y-5 bg-surface-subtle/50">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
        <p className="text-xs text-fg-muted max-w-2xl">
          {pack.law}. Due {pack.dueDate ? <span className="text-fg font-medium">{fmtDate(pack.dueDate)}</span> : "on the triggering resolution"} · {pack.dueRule}.
        </p>
        <div className="flex flex-wrap gap-2">
          {showCompany && (
            <Link href={`/startups/${company.slug}?tab=filings`} className="btn btn-secondary btn-sm">
              Open company
            </Link>
          )}
          <Button variant="secondary" size="sm" onClick={() => void download(company.slug, `${pack.form} filing pack`, `${fileBase}.md`, renderPackText(pack, company))}>
            <FileDown className="h-3.5 w-3.5" />
            Download pack
          </Button>
          {csv && (
            <Button variant="secondary" size="sm" onClick={() => void download(company.slug, `${pack.form} ${pack.table!.title}`, `${fileBase}-${pack.table!.title.toLowerCase().replace(/\s+/g, "-")}.csv`, csv, "text/csv")}>
              <Download className="h-3.5 w-3.5" />
              {pack.table!.title} CSV
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5 min-w-0">
          <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 rounded-xl border border-line bg-surface p-4">
            {pack.fields.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-xs text-fg-muted">{f.label}</dt>
                <dd className={cn("text-[13px] break-words", f.missing ? "text-due dark:text-due" : "text-fg")}>{f.value}</dd>
              </div>
            ))}
          </dl>
          {pack.table && (
            <div className="rounded-xl border border-line bg-surface overflow-hidden">
              <p className="px-4 py-2.5 text-xs font-medium text-fg-secondary border-b border-line">{pack.table.title}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-fg-muted bg-surface-subtle">
                    <tr>
                      {pack.table.head.map((h) => (
                        <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pack.table.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((c, j) => (
                          <td key={j} className={cn("px-3 py-2 whitespace-nowrap", typeof c === "number" && "text-right font-num", c === "MISSING" && "text-due dark:text-due")}>
                            {typeof c === "number" ? c.toLocaleString("en-IN") : c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
            <p className="text-xs font-medium text-fg-secondary">Before filing</p>
            <ul className="space-y-1.5">
              {pack.checks.map((c, i) => (
                <li key={i} className="flex gap-2 text-xs">
                  {c.level === "error" ? (
                    <OctagonAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-late" />
                  ) : c.level === "warning" ? (
                    <CircleAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-due" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-accent" />
                  )}
                  <span className="text-fg-secondary">{c.text}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
            <p className="text-xs font-medium text-fg-secondary">Attachments</p>
            <ul className="space-y-1.5">
              {pack.attachments.map((a) => (
                <li key={a.name} className="flex gap-2 text-xs">
                  {a.ready ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-accent" /> : <Circle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-fg-faint" />}
                  <span>
                    <span className="text-fg">{a.name}</span>
                    {a.note && <span className="block text-fg-muted">{a.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 space-y-3 no-print">
            <p className="text-xs font-medium text-fg-secondary">Review status</p>
            {pack.status === "filed" ? (
              <div className="space-y-2 text-xs">
                <p className="text-fg">
                  Filed {pack.filedOn ? `on ${fmtDate(pack.filedOn)}` : ""}
                  {pack.srn ? ` · ${pack.authority === "MCA" ? "SRN" : "Ref."} ${pack.srn}` : ""}
                </p>
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => setStatus("to_prepare")}>
                  Reopen
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input aria-label={pack.authority === "MCA" ? "SRN" : "FIRMS reference"} placeholder={pack.authority === "MCA" ? "SRN" : "FIRMS ref."} value={srn} onChange={(e) => setSrn(e.target.value.toUpperCase())} className="h-8 text-xs" />
                  <Input aria-label="Filed on" type="date" value={filedOn} onChange={(e) => setFiledOn(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {pack.status === "to_prepare" && (
                    <Button variant="secondary" size="sm" disabled={saving} onClick={() => setStatus("prepared")}>
                      Mark prepared
                    </Button>
                  )}
                  <Button size="sm" disabled={saving} onClick={() => setStatus("filed")}>
                    Mark filed
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QueueSummary({ items }: { items: PackItem[] }) {
  const count = (u: Urgency[]) => items.filter((i) => u.includes(i.pack.urgency)).length;
  const cards: [string, number, string, string][] = [
    ["Overdue or blocked", count(["overdue", "blocked"]), "need action now", "text-late dark:text-late"],
    ["Due in 10 days", count(["due_soon"]), "prepare this week", "text-due dark:text-due"],
    ["Upcoming", count(["upcoming"]), "on the calendar", "text-fg"],
    ["Filed", count(["done"]), "with SRN on record", "text-accent"],
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map(([label, n, hint, tone]) => (
        <Card key={label} className="p-5">
          <p className="text-xs font-medium text-fg-muted">{label}</p>
          <p className={cn("mt-1.5 font-num text-xl font-semibold", n ? tone : "text-fg")}>{n}</p>
          <p className="mt-1 text-xs text-fg-muted">{hint}</p>
        </Card>
      ))}
    </div>
  );
}
