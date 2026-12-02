"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import type { CompanyFilings } from "@/lib/filings/queue";
import type { PackForm, Urgency } from "@/lib/filings/packs";
import { PackList, QueueSummary, type PackItem } from "./pack-list";
import { Select } from "@/components/ui/primitives";

const URGENCY_ORDER: Record<Urgency, number> = { blocked: 0, overdue: 1, due_soon: 2, upcoming: 3, done: 4 };

export function FilingQueue({ companies }: { companies: CompanyFilings[] }) {
  const router = useRouter();
  const [company, setCompany] = useState("all");
  const [form, setForm] = useState<"all" | PackForm>("all");
  const [show, setShow] = useState<"open" | "all">("open");

  const all: PackItem[] = useMemo(
    () =>
      companies
        .flatMap((c) => c.packs.map((pack) => ({ company: c.company, pack })))
        .sort(
          (a, b) =>
            URGENCY_ORDER[a.pack.urgency] - URGENCY_ORDER[b.pack.urgency] ||
            (a.pack.dueDate ?? "9999").localeCompare(b.pack.dueDate ?? "9999") ||
            a.company.name.localeCompare(b.company.name),
        ),
    [companies],
  );
  const scoped = all.filter((i) => (company === "all" || i.company.slug === company) && (form === "all" || i.pack.form === form));
  const visible = show === "open" ? scoped.filter((i) => i.pack.status !== "filed") : scoped;
  const forms = [...new Set(all.map((i) => i.pack.form))].sort();

  return (
    <div className="page space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <h1 className="page-title text-fg">Filing queue</h1>
          <p className="text-[13px] text-fg-secondary leading-relaxed">
            Every client&apos;s MCA and RBI filings in one list, generated from their registers. Open a pack to see the prefilled values, the
            allottee list and what&apos;s still missing, then mark it filed with the SRN.
          </p>
        </div>
        <Link href="/import" className="btn btn-secondary btn-sm shrink-0">
          <FileUp className="h-3.5 w-3.5" />
          Import a client&apos;s cap table
        </Link>
      </div>

      <QueueSummary items={scoped} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-56">
          <Select aria-label="Client" value={company} onChange={(e) => setCompany(e.target.value)} className="h-8 text-xs">
            <option value="all">All clients ({companies.length})</option>
            {companies.map((c) => (
              <option key={c.company.slug} value={c.company.slug}>
                {c.company.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-40">
          <Select aria-label="Form" value={form} onChange={(e) => setForm(e.target.value as "all" | PackForm)} className="h-8 text-xs">
            <option value="all">All forms</option>
            {forms.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-36">
          <Select aria-label="Status" value={show} onChange={(e) => setShow(e.target.value as "open" | "all")} className="h-8 text-xs">
            <option value="open">Open only</option>
            <option value="all">Include filed</option>
          </Select>
        </div>
        <span className="text-xs text-fg-muted">{visible.length} pack{visible.length === 1 ? "" : "s"}</span>
      </div>

      <PackList items={visible} showCompany onChanged={() => router.refresh()} />
    </div>
  );
}
