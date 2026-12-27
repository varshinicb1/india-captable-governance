"use client";

import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { postOnce } from "@/lib/client/post-once";
import { useMemo, useState } from "react";
import { BASIS_LABEL, ownershipOnBasis, type OwnershipBasis } from "@/lib/domain/basis";
import Link from "next/link";
import {
  createColumnHelper,
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { Drawer } from "vaul";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Download,
  Edit3,
  FileUp,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { buildCapTable } from "@/lib/domain/captable";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import type { InstrumentRow, StartupRow } from "@/lib/queries";
import { fmtInr, fmtInrCompact, fmtNum, fmtPct, HOLDER_TYPE_LABEL, KIND_LABEL } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { EquityDonutChart } from "@/components/ui/equity-charts-lazy";
import { EmptyState } from "@/components/brand/RiveAsset";
import { KineticInrCompact, KineticInt, KineticPct } from "@/components/ui/kinetic-number";
import { useMoney } from "@/jurisdictions/react";
import { logGeneratedDocument } from "@/lib/audit/client";

interface Props {
  startup: StartupRow;
  instruments: InstrumentRow[];
  onRefresh: () => Promise<void>;
}

const KIND_TONE: Record<string, "blue" | "violet" | "emerald" | "amber" | "rose" | "neutral"> = {
  equity: "blue",
  ccps: "violet",
  ccd: "amber",
  isafe: "amber",
  esop_pool: "neutral",
  esop_grant: "emerald",
  phantom: "rose",
  rev_share: "rose",
};

interface EnrichedInstrumentRow extends InstrumentRow {
  fdShares: number;
  fdPct: number;
}

interface FormState {
  holder: string;
  holderType: Instrument["holderType"];
  kind: InstrumentKind;
  series: string;
  shares: string;
  vestedShares: string;
  investedInr: string;
  conversionRatio: string;
  liqMultiple: string;
  participating: boolean;
  participationCapMultiple: string;
  seniority: string;
  strikeInr: string;
  interestPct: string;
  discountPct: string;
  capInr: string;
  paidToDateInr: string;
  accruedYears: string;
  issueDate: string;
  notes: string;
}

const emptyForm = (): FormState => ({
  holder: "",
  holderType: "investor",
  kind: "ccps",
  series: "Series A CCPS",
  shares: "100000",
  vestedShares: "0",
  investedInr: "10000000",
  conversionRatio: "1",
  liqMultiple: "1",
  participating: false,
  participationCapMultiple: "0",
  seniority: "1",
  strikeInr: "10",
  interestPct: "10",
  discountPct: "20",
  capInr: "300000000",
  paidToDateInr: "0",
  accruedYears: "1",
  issueDate: new Date().toISOString().slice(0, 10),
  notes: "",
});

const fromRow = (r: InstrumentRow): FormState => ({
  holder: r.holder,
  holderType: r.holderType as Instrument["holderType"],
  kind: r.kind as InstrumentKind,
  series: r.series,
  shares: String(r.shares),
  vestedShares: String(r.vestedShares),
  investedInr: String(r.investedInr),
  conversionRatio: String(r.conversionRatio),
  liqMultiple: String(r.liqMultiple),
  participating: r.participating,
  participationCapMultiple: String(r.participationCapMultiple),
  seniority: String(r.seniority),
  strikeInr: String(r.strikeInr),
  interestPct: String(r.interestPct),
  discountPct: String(r.discountPct),
  capInr: String(r.capInr),
  paidToDateInr: String(r.paidToDateInr),
  accruedYears: String(r.accruedYears),
  issueDate: r.issueDate ?? "",
  notes: r.notes ?? "",
});

const capTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

const columnHelper = createColumnHelper<typeof capTableFeatures, EnrichedInstrumentRow>();

export function CapTableTab({ startup, instruments, onRefresh }: Props) {
  const { money: fmtInr, compact: fmtInrCompact, number: fmtNum } = useMoney();
  const [filterKind, setFilterKind] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "fdPct", desc: true }]);
  const [inspectedRow, setInspectedRow] = useState<EnrichedInstrumentRow | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const domainInstruments: Instrument[] = useMemo(
    () =>
      instruments.map((r) => ({
        id: r.id,
        holder: r.holder,
        holderType: r.holderType as Instrument["holderType"],
        kind: r.kind as InstrumentKind,
        series: r.series,
        shares: r.shares,
        vestedShares: r.vestedShares,
        investedInr: r.investedInr,
        conversionRatio: r.conversionRatio,
        liqMultiple: r.liqMultiple,
        participating: r.participating,
        participationCapMultiple: r.participationCapMultiple,
        seniority: r.seniority,
        strikeInr: r.strikeInr,
        interestPct: r.interestPct,
        discountPct: r.discountPct,
        capInr: r.capInr,
        paidToDateInr: r.paidToDateInr,
        accruedYears: r.accruedYears,
      })),
    [instruments],
  );

  const cap = useMemo(() => buildCapTable(domainInstruments), [domainInstruments]);
  const [basis, setBasis] = useState<OwnershipBasis>("fully_diluted");
  const basisPct = useMemo(() => {
    const r = ownershipOnBasis(domainInstruments, basis);
    return { total: r.total, pct: new Map(r.rows.map((x) => [`${x.holder}|${x.holderType}`, x.pct])) };
  }, [domainInstruments, basis]);

  const byGroup = useMemo(() => {
    const groups = {
      founder: { pct: 0, shares: 0 },
      investor: { pct: 0, shares: 0 },
      employee: { pct: 0, shares: 0 },
      pool: { pct: 0, shares: 0 },
      advisor: { pct: 0, shares: 0 },
    };
    for (const h of cap.holdings) {
      groups[h.holderType].pct += h.fdPct;
      groups[h.holderType].shares += h.fdShares;
    }
    return groups;
  }, [cap]);

  const enrichedRows: EnrichedInstrumentRow[] = useMemo(() => {
    return instruments.map((r) => {
      let fdShares = 0;
      if (r.kind === "equity" || r.kind === "esop_pool" || r.kind === "esop_grant") {
        fdShares = r.shares;
      } else if (r.kind === "ccps") {
        fdShares = Math.round(r.shares * (r.conversionRatio || 1));
      }
      const fdPct = cap.totalFd > 0 ? (fdShares / cap.totalFd) * 100 : 0;
      return { ...r, fdShares, fdPct };
    });
  }, [instruments, cap.totalFd]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRows.filter((r) => {
      if (filterKind !== "all" && r.kind !== filterKind) return false;
      if (!q) return true;
      return (
        r.holder.toLowerCase().includes(q) ||
        r.series.toLowerCase().includes(q) ||
        (KIND_LABEL[r.kind] ?? r.kind).toLowerCase().includes(q) ||
        (r.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [enrichedRows, filterKind, searchQuery]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (row: InstrumentRow) => {
    setInspectedRow(null);
    setEditingId(row.id);
    setForm(fromRow(row));
    setModalOpen(true);
  };

  const handleSave = async (): Promise<Refusal | void> => {
    setSaving(true);
    try {
      const payload = {
        holder: form.holder.trim(),
        holderType: form.holderType,
        kind: form.kind,
        series: form.series.trim(),
        shares: form.shares || 0,
        vestedShares: form.vestedShares || 0,
        investedInr: form.investedInr || 0,
        conversionRatio: Number(form.conversionRatio) || 1,
        liqMultiple: Number(form.liqMultiple) || 1,
        participating: form.participating,
        participationCapMultiple: Number(form.participationCapMultiple) || 0,
        seniority: Number(form.seniority) || 1,
        strikeInr: Number(form.strikeInr) || 0,
        interestPct: Number(form.interestPct) || 0,
        discountPct: Number(form.discountPct) || 0,
        capInr: Number(form.capInr) || 0,
        paidToDateInr: Number(form.paidToDateInr) || 0,
        accruedYears: Number(form.accruedYears) || 0,
        issueDate: form.issueDate || null,
        notes: form.notes || null,
      };
      const res = editingId
        ? await fetch(`/api/instruments/${editingId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })
        : await postOnce(`/api/startups/${startup.slug}/instruments`, payload);
      if (!res.ok) return (await res.json().catch(() => ({}))) as Refusal;
      await onRefresh();
      setModalOpen(false);
      toast.success(editingId ? "Instrument updated and logged to SHA-256 audit chain." : "Instrument recorded in cap table.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, holder: string) => {
    if (!window.confirm(`Remove instrument for "${holder}"? This immediately updates dilution and waterfall models.`)) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/instruments/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        throw new Error(j.error ?? "Delete failed");
      }
      if (inspectedRow?.id === id) setInspectedRow(null);
      await onRefresh();
      toast.success(`Removed instrument for ${holder}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  const exportCsv = async () => {
    const header = ["Stakeholder", "Role", "Instrument", "Series", "Shares/Units", "Vested", "Invested (INR)", "Issue Date", "Notes"];
    const rows = instruments.map((i) => [
      `"${i.holder.replaceAll('"', '""')}"`,
      i.holderType,
      i.kind,
      `"${i.series.replaceAll('"', '""')}"`,
      i.shares,
      i.vestedShares,
      i.investedInr,
      i.issueDate ?? "",
      `"${(i.notes ?? "").replaceAll('"', '""')}"`,
    ]);
    const csv = [
      `"# Cap table export: ${startup.name} (${startup.cin}). Not a statutory register."`,
      header.join(","),
      ...rows.map((r) => r.join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    try {
      await logGeneratedDocument({ kind: "cap_table_csv", title: `Cap table of ${startup.name}`, format: "csv", startupSlug: startup.slug, content: blob });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export stopped.");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${startup.slug}-cap-table.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Exported ${instruments.length} instruments to CSV.`);
  };

  const columns = useMemo<ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>[]>(
    () => [
      columnHelper.accessor("holder", {
        header: "Stakeholder and series",
        cell: (info) => {
          const r = info.row.original;
          return (
            <div>
              <div className="font-medium text-fg flex items-center gap-1.5">
                {r.holder}
                {r.notes && (
                  <span title="Contains AES-256-GCM encrypted notes" className="text-accent">
                    <Lock className="h-3 w-3" />
                  </span>
                )}
              </div>
              <div className="text-xs text-fg-muted">
                {r.series} {r.issueDate ? `· ${r.issueDate}` : ""}
              </div>
            </div>
          );
        },
      }) as ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>,
      columnHelper.accessor("kind", {
        header: "Class",
        cell: (info) => {
          const kind = info.getValue();
          return <Badge tone={KIND_TONE[kind] ?? "neutral"}>{KIND_LABEL[kind] ?? kind}</Badge>;
        },
      }) as ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>,
      columnHelper.accessor("shares", {
        header: "Shares / Units",
        meta: { align: "right" },
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="text-right font-num">
              <div className="font-medium">{r.shares > 0 ? fmtNum(r.shares) : "—"}</div>
              {(r.kind === "esop_grant" || r.kind === "phantom") && r.shares > 0 && (
                <div className="text-xs text-accent">
                  {Math.round((r.vestedShares / r.shares) * 100)}% vested
                </div>
              )}
            </div>
          );
        },
      }) as ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>,
      columnHelper.accessor("fdPct", {
        header: "FD %",
        meta: { align: "right" },
        cell: (info) => {
          const v = info.getValue();
          return (
            <div className="text-right font-num font-semibold text-accent">
              {v > 0 ? fmtPct(v, 2) : "—"}
            </div>
          );
        },
      }) as ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>,
      columnHelper.accessor("investedInr", {
        header: "Invested / Principal",
        meta: { align: "right" },
        cell: (info) => {
          const v = info.getValue();
          return <div className="text-right font-num font-medium">{v > 0 ? fmtInrCompact(v) : "—"}</div>;
        },
      }) as ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>,
    ],
    [fmtInrCompact, fmtNum],
  );

  const table = useTable({
    features: capTableFeatures,
    data: filteredRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });

  // A company added a minute ago has nothing issued yet: a donut of nothing ("100% / 0 sh") reads as broken.
  const capTableEmpty = cap.totalFd <= 0;
  const headroomPct = startup.authorisedShares > 0 ? Math.min(100, (cap.totalFd / startup.authorisedShares) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Executive Kinetic Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">
            Fully diluted shares
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticInt value={cap.totalFd} />
          </p>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            Issued {fmtNum(cap.totalIssued)} · FV {fmtInr(startup.faceValueInr)}
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-fg-muted">
              Authorised capital
            </p>
            <span className="text-xs font-num font-medium text-fg-secondary">
              <KineticPct value={headroomPct} decimals={1} />
            </span>
          </div>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticInt value={startup.authorisedShares} />
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)] ${headroomPct > 85 ? "bg-due" : "bg-accent"}`}
              style={{ width: `${headroomPct}%` }}
            />
          </div>
        </Card>

        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">
            ESOP Pool Breakdown
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticInt value={cap.totalEsopPool} />
          </p>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            {fmtNum(cap.vestedOptions)} vested · {fmtNum(cap.unallocatedPool)} unalloc.
          </p>
        </Card>

        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">
            Notes and obligations
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-accent">
            <KineticInrCompact value={cap.unconvertedNotesInr} />
          </p>
          <p className="mt-1.5 text-xs text-fg-muted font-num">
            {cap.unconvertedNotes.length} note(s) · {fmtNum(cap.phantomUnits)} phantom · {fmtInrCompact(cap.revShareRemainingInr)} RBF
          </p>
        </Card>
      </div>

      {/* Interactive Recharts Equity Donut Chart */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">Fully diluted ownership split</h2>
{!capTableEmpty && (
            <p className="text-xs text-fg-muted mt-0.5">
              Hover any slice or stakeholder class card to inspect exact share counts. Unconverted CCD/iSAFE notes and cash-settled phantom units are tracked separately.
            </p>
            )}
          </div>
          {!capTableEmpty && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Link href={`/import?company=${startup.slug}`} className="btn btn-secondary btn-sm">
              <FileUp className="h-3.5 w-3.5" />
              Import
            </Link>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add instrument
            </Button>
          </div>
          )}
        </div>

        {capTableEmpty ? (
          <EmptyState
            kind="people"
            title="No shares on the register yet"
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Add instrument
              </Button>
            }
          >
            Add the founders&apos; equity shares to draw the ownership split, or{" "}
            <Link href={`/import?company=${startup.slug}`} className="underline underline-offset-2 hover:text-fg">
              import a cap table
            </Link>
            .
          </EmptyState>
        ) : (
        <EquityDonutChart
          totalShares={cap.totalFd}
          segments={[
            { label: "Founders", pct: byGroup.founder.pct, shares: byGroup.founder.shares, color: "var(--chart-1)" },
            { label: "Investors (CCPS)", pct: byGroup.investor.pct, shares: byGroup.investor.shares, color: "var(--chart-2)" },
            { label: "Employees & grants", pct: byGroup.employee.pct, shares: byGroup.employee.shares, color: "var(--chart-3)" },
            { label: "Unallocated ESOP pool", pct: byGroup.pool.pct, shares: byGroup.pool.shares, color: "var(--chart-5)" },
            ...(byGroup.advisor.pct > 0
              ? [{ label: "Advisors", pct: byGroup.advisor.pct, shares: byGroup.advisor.shares, color: "var(--chart-4)" }]
              : []),
          ]}
        />
        )}
      </Card>

      {/* Stakeholder Ownership Register */}
      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between">
          <h3 className="text-sm font-semibold tracking-tight">Stakeholder ownership register</h3>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Ownership basis" className="inline-flex rounded-lg bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-line">
              {(Object.keys(BASIS_LABEL) as OwnershipBasis[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={basis === b}
                  onClick={() => setBasis(b)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${basis === b ? "bg-surface text-fg shadow-2xs" : "text-fg-muted"}`}
                >
                  {BASIS_LABEL[b]}
                </button>
              ))}
            </div>
            <span className="text-xs font-num text-fg-muted">{cap.holdings.length} holders</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              <tr>
                <th className="px-6 py-3.5 font-medium">Stakeholder</th>
                <th className="px-4 py-3.5 font-medium">Category</th>
                <th className="px-4 py-3.5 font-medium text-right">Issued Shares</th>
                <th className="px-4 py-3.5 font-medium text-right">FD Shares</th>
                <th className="px-4 py-3.5 font-medium text-right" title={`Out of ${fmtNum(basisPct.total)} ${BASIS_LABEL[basis].toLowerCase()} shares`}>
                  {BASIS_LABEL[basis]} %
                </th>
                <th className="px-6 py-3.5 font-medium text-right">Invested Capital</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {cap.holdings.map((h) => (
                <tr key={`${h.holder}-${h.holderType}`} className="hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025] transition-colors">
                  <td className="px-6 py-3.5 font-medium text-fg">{h.holder}</td>
                  <td className="px-4 py-3.5">
                    <Badge tone={h.holderType === "founder" ? "blue" : h.holderType === "investor" ? "violet" : h.holderType === "employee" ? "emerald" : "neutral"}>
                      {HOLDER_TYPE_LABEL[h.holderType] ?? h.holderType}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-right font-num text-xs text-fg-secondary">
                    {fmtNum(h.issuedShares)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-num text-xs font-medium">{fmtNum(h.fdShares)}</td>
                  <td className="px-4 py-3.5 text-right font-num text-xs font-semibold text-accent">
                    {basisPct.pct.has(`${h.holder}|${h.holderType}`) ? fmtPct(basisPct.pct.get(`${h.holder}|${h.holderType}`)!) : "—"}
                  </td>
                  <td className="px-6 py-3.5 text-right font-num text-xs text-fg-secondary">
                    {h.investedInr > 0 ? fmtInrCompact(h.investedInr) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Financial-Grade Sortable/Filterable TanStack Securities Ledger + Vaul Inspector */}
      <Card className="overflow-hidden">
        <div className="px-6 py-5 border-b border-line space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold tracking-tight">Securities &amp; instruments ledger</h3>
              <p className="text-xs text-fg-muted mt-0.5">
                Click any column header to sort, or click any row to open the Slide-Over Instrument Inspector Drawer.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search holder, series, class…"
                className="pl-8.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["all", "equity", "ccps", "ccd", "isafe", "esop_pool", "esop_grant", "phantom", "rev_share", "warrant", "sar"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterKind(k)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  filterKind === k
                    ? "bg-surface text-fg shadow-[0_1px_2px_rgba(46,38,24,0.12)]"
                    : "bg-surface-subtle text-fg-secondary hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
                }`}
              >
                {k === "all" ? `All (${instruments.length})` : KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => {
                    const isRight = (header.column.columnDef.meta as { align?: string } | undefined)?.align === "right";
                    const sorted = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        className={`px-4 first:pl-6 py-3 font-medium select-none ${isRight ? "text-right" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 hover:text-fg dark:hover:text-fg-muted transition cursor-pointer ${
                            isRight ? "flex-row-reverse" : ""
                          }`}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-accent" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="h-3 w-3 text-accent" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                  <th className="px-6 py-3 font-medium text-right">Actions</th>
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-fg-muted">
                    No instruments match your filter. Click &ldquo;Add Instrument&rdquo; to record one.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const r = row.original;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setInspectedRow(r)}
                      className="hover:bg-surface-subtle/90 dark:hover:bg-white/[0.03] transition-colors cursor-pointer group"
                    >
                      {row.getAllCells().map((cell) => (
                        <td key={cell.id} className="px-4 first:pl-6 py-3.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                      <td className="px-6 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectedRow(r)}
                            aria-label={`Inspect ${r.holder}`}
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-accent cursor-pointer"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            aria-label={`Edit ${r.holder}`}
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-fg cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === r.id}
                            onClick={() => handleDelete(r.id, r.holder)}
                            aria-label={`Delete ${r.holder}`}
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-late-soft dark:hover:bg-late-soft hover:text-late cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Vaul Slide-Over Instrument Inspector Drawer */}
      <Drawer.Root
        direction="right"
        open={Boolean(inspectedRow)}
        onOpenChange={(open) => {
          if (!open) setInspectedRow(null);
        }}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs" />
          <Drawer.Content className="fixed inset-y-0 right-0 z-50 w-full max-w-md glass-solid border-l border-line shadow-2xl flex flex-col focus:outline-none">
            {inspectedRow && (
              <>
                <div className="px-6 py-5 border-b border-line flex items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={KIND_TONE[inspectedRow.kind] ?? "neutral"}>
                        {KIND_LABEL[inspectedRow.kind] ?? inspectedRow.kind}
                      </Badge>
                      <Badge tone="neutral">
                        {HOLDER_TYPE_LABEL[inspectedRow.holderType] ?? inspectedRow.holderType}
                      </Badge>
                    </div>
                    <Drawer.Title className="text-lg font-semibold tracking-[-0.015em] text-fg truncate">
                      {inspectedRow.holder}
                    </Drawer.Title>
                    <Drawer.Description className="text-xs text-fg-muted">
                      {inspectedRow.series} {inspectedRow.issueDate ? `· Issued ${inspectedRow.issueDate}` : ""}
                    </Drawer.Description>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedRow(null)}
                    aria-label="Close inspector"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="rounded-xl bg-surface-subtle border border-line p-3.5">
                      <p className="text-xs font-medium text-fg-muted">Shares / units</p>
                      <p className="mt-1 font-num text-lg font-semibold text-fg">
                        {inspectedRow.shares > 0 ? fmtNum(inspectedRow.shares) : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle border border-line p-3.5">
                      <p className="text-xs font-medium text-fg-muted">FD Ownership</p>
                      <p className="mt-1 font-num text-lg font-semibold text-accent">
                        {inspectedRow.fdPct > 0 ? fmtPct(inspectedRow.fdPct, 2) : "Non-FD"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle border border-line p-3.5">
                      <p className="text-xs font-medium text-fg-muted">Invested / principal</p>
                      <p className="mt-1 font-num text-lg font-semibold text-fg">
                        {inspectedRow.investedInr > 0 ? fmtInrCompact(inspectedRow.investedInr) : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle border border-line p-3.5">
                      <p className="text-xs font-medium text-fg-muted">As-Converted Shares</p>
                      <p className="mt-1 font-num text-lg font-semibold text-fg">
                        {inspectedRow.fdShares > 0 ? fmtNum(inspectedRow.fdShares) : "—"}
                      </p>
                    </div>
                  </div>

                  {/* Vesting Breakdown for ESOP / Phantom */}
                  {(inspectedRow.kind === "esop_grant" || inspectedRow.kind === "phantom") && inspectedRow.shares > 0 && (
                    <div className="rounded-xl border border-line p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-fg">Vesting Progress</span>
                        <span className="font-num font-semibold text-accent">
                          {Math.round((inspectedRow.vestedShares / inspectedRow.shares) * 100)}% vested
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.min(100, (inspectedRow.vestedShares / inspectedRow.shares) * 100)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-xs font-num text-fg-muted">
                        <span>Vested: {fmtNum(inspectedRow.vestedShares)}</span>
                        <span>Unvested: {fmtNum(Math.max(0, inspectedRow.shares - inspectedRow.vestedShares))}</span>
                        <span>Strike: {fmtInr(inspectedRow.strikeInr)}</span>
                      </div>
                    </div>
                  )}

                  {/* Instrument-Specific Contractual Terms */}
                  <div className="rounded-xl border border-line p-4 space-y-2.5 text-xs">
                    <p className="text-xs font-medium text-fg-muted">
                      Economic &amp; Preference Terms
                    </p>
                    {inspectedRow.kind === "ccps" && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Liquidation Preference</span>
                          <span className="font-medium">{inspectedRow.liqMultiple}x</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Participation</span>
                          <span className="font-sans font-medium">
                            {inspectedRow.participating
                              ? inspectedRow.participationCapMultiple > 0
                                ? `Participating (${inspectedRow.participationCapMultiple}x cap)`
                                : "Participating (Uncapped)"
                              : "Non-Participating"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Seniority Rank</span>
                          <span className="font-medium">Rank {inspectedRow.seniority}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Conversion Ratio</span>
                          <span className="font-medium">{inspectedRow.conversionRatio}:1</span>
                        </div>
                      </div>
                    )}
                    {(inspectedRow.kind === "ccd" || inspectedRow.kind === "isafe") && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Valuation Cap</span>
                          <span className="font-medium">
                            {inspectedRow.capInr > 0 ? fmtInrCompact(inspectedRow.capInr) : "Uncapped"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Conversion Discount</span>
                          <span className="font-medium">{inspectedRow.discountPct}%</span>
                        </div>
                        {inspectedRow.kind === "ccd" && (
                          <>
                            <div className="flex justify-between">
                              <span className="font-sans text-fg-muted">Simple Interest</span>
                              <span className="font-medium">{inspectedRow.interestPct}% p.a.</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-sans text-fg-muted">Accrued Duration</span>
                              <span className="font-medium">{inspectedRow.accruedYears} years</span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                    {inspectedRow.kind === "rev_share" && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Repayment Cap</span>
                          <span className="font-medium">{inspectedRow.liqMultiple}x</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Repaid to date</span>
                          <span className="font-medium">{fmtInrCompact(inspectedRow.paidToDateInr)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-fg-muted">Remaining Obligation</span>
                          <span className="font-semibold text-late dark:text-late">
                            {fmtInrCompact(Math.max(0, inspectedRow.investedInr * inspectedRow.liqMultiple - inspectedRow.paidToDateInr))}
                          </span>
                        </div>
                      </div>
                    )}
                    {(inspectedRow.kind === "equity" || inspectedRow.kind === "esop_pool") && (
                      <p className="text-fg-secondary">
                        Standard equity / reserve class · Face Value {fmtInr(startup.faceValueInr)} per share.
                      </p>
                    )}
                    {(inspectedRow.kind === "esop_grant" || inspectedRow.kind === "phantom") && (
                      <p className="text-fg-secondary">
                        Exercise / base strike price: {fmtInr(inspectedRow.strikeInr)} ·{" "}
                        {inspectedRow.kind === "phantom" ? "Cash-settled appreciation right" : "Equity-settled ESOP option grant"}.
                      </p>
                    )}
                  </div>

                  {/* AES-256-GCM Encrypted Notes Panel */}
                  <div className="rounded-xl bg-surface-subtle border border-line p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-fg-muted">
                        Confidential register notes
                      </span>
                      <Badge tone="emerald">
                        <Lock className="h-2.5 w-2.5" />
                        AES-256-GCM
                      </Badge>
                    </div>
                    <p className="text-xs text-fg-secondary leading-relaxed">
                      {inspectedRow.notes || "No confidential register notes attached to this security."}
                    </p>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-line flex items-center justify-between gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={deletingId === inspectedRow.id}
                    onClick={() => handleDelete(inspectedRow.id, inspectedRow.holder)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                  <Button size="sm" onClick={() => openEdit(inspectedRow)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit instrument
                  </Button>
                </div>
              </>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      {/* Add / Edit Instrument Dialog */}
      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingId ? "Edit security or instrument" : "Add security or instrument"}
        description="Persists to DB, updates the SHA-256 audit chain, and immediately recomputes dilution and exit waterfalls."
      >
        <CheckedForm onSend={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Stakeholder name" name="holder">
              <Input
                required
                value={form.holder}
                onChange={(e) => setForm({ ...form, holder: e.target.value })}
                placeholder="e.g. Sahyadri Seed Fund"
              />
            </Field>
            <Field label="Stakeholder type" name="holderType">
              <Select
                value={form.holderType}
                onChange={(e) => setForm({ ...form, holderType: e.target.value as Instrument["holderType"] })}
              >
                <option value="founder">Founder</option>
                <option value="investor">Investor</option>
                <option value="employee">Employee</option>
                <option value="advisor">Advisor</option>
                <option value="pool">ESOP Pool</option>
              </Select>
            </Field>
            <Field label="Instrument kind" name="kind">
              <Select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as InstrumentKind })}
              >
                <option value="equity">Equity Shares</option>
                <option value="ccps">CCPS (Compulsorily Convertible Preference)</option>
                <option value="ccd">CCD (Compulsorily Convertible Debenture)</option>
                <option value="isafe">iSAFE-style Note</option>
                <option value="esop_pool">ESOP Pool (Unallocated)</option>
                <option value="esop_grant">ESOP Grant (Employee Options)</option>
                <option value="phantom">Phantom Units (Cash-settled)</option>
                <option value="rev_share">Revenue-Share Agreement</option>
                <option value="warrant">Share Warrant</option>
                <option value="sar">SARs (Cash-settled)</option>
              </Select>
            </Field>
            <Field label="Series / class label" name="series">
              <Input
                required
                value={form.series}
                onChange={(e) => setForm({ ...form, series: e.target.value })}
                placeholder="e.g. Series A CCPS, ESOP 2022"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {form.kind !== "ccd" && form.kind !== "isafe" && form.kind !== "rev_share" && (
              <Field label={form.kind === "phantom" || form.kind === "sar" ? "Units" : form.kind === "warrant" ? "Shares under the warrant" : "Number of shares or options"} name="shares">
                <Input type="number" min={0} step="1" value={form.shares} onChange={(e) => setForm({ ...form, shares: e.target.value })} />
              </Field>
            )}
            {(form.kind === "esop_grant" || form.kind === "phantom" || form.kind === "sar") && (
              <Field label="Vested options / units" name="vestedShares" hint="Must not exceed total granted shares">
                <Input type="number" min={0} step="1" value={form.vestedShares} onChange={(e) => setForm({ ...form, vestedShares: e.target.value })} />
              </Field>
            )}
            {(form.kind === "ccps" || form.kind === "ccd" || form.kind === "isafe" || form.kind === "rev_share" || form.kind === "equity" || form.kind === "warrant") && (
              <Field label={form.kind === "warrant" ? "Paid upfront for the warrant (INR)" : "Invested or principal amount (INR)"} name="investedInr">
                <Input type="number" min={0} step="any" value={form.investedInr} onChange={(e) => setForm({ ...form, investedInr: e.target.value })} />
              </Field>
            )}
            {(form.kind === "esop_grant" || form.kind === "phantom" || form.kind === "sar" || form.kind === "warrant") && (
              <Field label={form.kind === "warrant" ? "Exercise price per share (INR)" : "Strike or base price (INR)"} name="strikeInr">
                <Input type="number" min={0} step="any" value={form.strikeInr} onChange={(e) => setForm({ ...form, strikeInr: e.target.value })} />
              </Field>
            )}
          </div>

          {form.kind === "ccps" && (
            <div className="rounded-xl bg-surface-subtle border border-line p-4 space-y-3">
              <p className="text-xs font-semibold">CCPS Preference &amp; Conversion Terms</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Field label="Conv. Ratio" name="conversionRatio">
                  <Input type="number" min={0.1} step="0.1" value={form.conversionRatio} onChange={(e) => setForm({ ...form, conversionRatio: e.target.value })} />
                </Field>
                <Field label="Liq. Multiple (x)" name="liqMultiple">
                  <Input type="number" min={0} step="0.25" value={form.liqMultiple} onChange={(e) => setForm({ ...form, liqMultiple: e.target.value })} />
                </Field>
                <Field label="Seniority rank" name="seniority" hint="1 = most senior">
                  <Input type="number" min={1} max={10} step="1" value={form.seniority} onChange={(e) => setForm({ ...form, seniority: e.target.value })} />
                </Field>
                <Field label="Part. Cap (x)" name="participationCapMultiple" hint="0 = uncapped">
                  <Input type="number" min={0} step="any" value={form.participationCapMultiple} onChange={(e) => setForm({ ...form, participationCapMultiple: e.target.value })} />
                </Field>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.participating}
                  onChange={(e) => setForm({ ...form, participating: e.target.checked })}
                  className="rounded border-line-strong"
                />
                Participating preference (receives preference + pro-rata residual up to cap)
              </label>
            </div>
          )}

          {(form.kind === "ccd" || form.kind === "isafe") && (
            <div className="rounded-xl bg-surface-subtle border border-line p-4 grid grid-cols-2 gap-4">
              <Field label="Valuation Cap (INR)" name="capInr" hint="0 = uncapped">
                <Input type="number" min={0} step="any" value={form.capInr} onChange={(e) => setForm({ ...form, capInr: e.target.value })} />
              </Field>
              <Field label="Conversion Discount (%)" name="discountPct">
                <Input type="number" min={0} max={90} step="1" value={form.discountPct} onChange={(e) => setForm({ ...form, discountPct: e.target.value })} />
              </Field>
              {form.kind === "ccd" && (
                <>
                  <Field label="Annual simple interest (%)" name="interestPct">
                    <Input type="number" min={0} max={50} step="any" value={form.interestPct} onChange={(e) => setForm({ ...form, interestPct: e.target.value })} />
                  </Field>
                  <Field label="Accrued years" name="accruedYears">
                    <Input type="number" min={0} max={20} step="0.25" value={form.accruedYears} onChange={(e) => setForm({ ...form, accruedYears: e.target.value })} />
                  </Field>
                </>
              )}
            </div>
          )}

          {form.kind === "rev_share" && (
            <div className="rounded-xl bg-surface-subtle border border-line p-4 grid grid-cols-2 gap-4">
              <Field label="Repayment cap multiple (x)" name="liqMultiple">
                <Input type="number" min={1} step="0.1" value={form.liqMultiple} onChange={(e) => setForm({ ...form, liqMultiple: e.target.value })} />
              </Field>
              <Field label="Repaid to date (INR)" name="paidToDateInr">
                <Input type="number" min={0} step="any" value={form.paidToDateInr} onChange={(e) => setForm({ ...form, paidToDateInr: e.target.value })} />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Issue date" name="issueDate">
              <Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
            </Field>
            <Field label="Confidential Notes (AES-256-GCM encrypted)" name="notes">
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional terms or register notes" />
            </Field>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save Changes" : "Add Instrument"}
            </Button>
          </div>
        </CheckedForm>
      </Modal>
    </div>
  );
}
