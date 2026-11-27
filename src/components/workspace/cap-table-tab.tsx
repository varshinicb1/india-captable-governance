"use client";

import { useMemo, useState } from "react";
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
import { EquityDonutChart } from "@/components/ui/equity-charts";
import { KineticInrCompact, KineticInt, KineticPct } from "@/components/ui/kinetic-number";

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        holder: form.holder.trim(),
        holderType: form.holderType,
        kind: form.kind,
        series: form.series.trim(),
        shares: Number(form.shares) || 0,
        vestedShares: Number(form.vestedShares) || 0,
        investedInr: Number(form.investedInr) || 0,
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
      const url = editingId ? `/api/instruments/${editingId}` : `/api/startups/${startup.slug}/instruments`;
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to save instrument");
      await onRefresh();
      setModalOpen(false);
      toast.success(editingId ? "Instrument updated and logged to SHA-256 audit chain." : "Instrument recorded in cap table.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save instrument");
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

  const exportCsv = () => {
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
      `"# SYNTHETIC DEMO EXPORT — ${startup.name} (${startup.cin}) — NOT A STATUTORY REGISTER"`,
      header.join(","),
      ...rows.map((r) => r.join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${startup.slug}-captable-synthetic.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Exported ${instruments.length} instruments to CSV.`);
  };

  const columns = useMemo<ColumnDef<typeof capTableFeatures, EnrichedInstrumentRow, unknown>[]>(
    () => [
      columnHelper.accessor("holder", {
        header: "Stakeholder & Series",
        cell: (info) => {
          const r = info.row.original;
          return (
            <div>
              <div className="font-medium text-[#141413] dark:text-[#f5f4f0] flex items-center gap-1.5">
                {r.holder}
                {r.notes && (
                  <span title="Contains AES-256-GCM encrypted notes" className="text-[#0f766e] dark:text-[#14b8a6]">
                    <Lock className="h-3 w-3" />
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#787670] dark:text-[#8c96a2]">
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
                <div className="text-[11px] text-[#0f766e] dark:text-[#2dd4bf]">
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
            <div className="text-right font-num font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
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
    [],
  );

  const table = useTable({
    features: capTableFeatures,
    data: filteredRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });

  const headroomPct = startup.authorisedShares > 0 ? Math.min(100, (cap.totalFd / startup.authorisedShares) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Executive Kinetic Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Fully Diluted Shares
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={cap.totalFd} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2] font-num">
            Issued {fmtNum(cap.totalIssued)} · FV {fmtInr(startup.faceValueInr)}
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
              Authorised Capital
            </p>
            <span className="text-xs font-num font-medium text-[#52514c] dark:text-[#a8b0ba]">
              <KineticPct value={headroomPct} decimals={1} />
            </span>
          </div>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={startup.authorisedShares} />
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${headroomPct > 85 ? "bg-amber-600" : "bg-[#0f766e] dark:bg-[#14b8a6]"}`}
              style={{ width: `${headroomPct}%` }}
            />
          </div>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            ESOP Pool Breakdown
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            <KineticInt value={cap.totalEsopPool} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2] font-num">
            {fmtNum(cap.vestedOptions)} vested · {fmtNum(cap.unallocatedPool)} unalloc.
          </p>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Notes &amp; Obligations
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
            <KineticInrCompact value={cap.unconvertedNotesInr} />
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2] font-num">
            {cap.unconvertedNotes.length} note(s) · {fmtNum(cap.phantomUnits)} phantom · {fmtInrCompact(cap.revShareRemainingInr)} RBF
          </p>
        </Card>
      </div>

      {/* Interactive Recharts Equity Donut Chart */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">Fully Diluted Ownership Split</h2>
            <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
              Hover any slice or stakeholder class card to inspect exact share counts. Unconverted CCD/iSAFE notes and cash-settled phantom units are tracked separately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add Instrument
            </Button>
          </div>
        </div>

        <EquityDonutChart
          totalShares={cap.totalFd}
          segments={[
            { label: "Founders", pct: byGroup.founder.pct, shares: byGroup.founder.shares, color: "#0f766e" },
            { label: "Investors (CCPS)", pct: byGroup.investor.pct, shares: byGroup.investor.shares, color: "#334155" },
            { label: "Employees & Grants", pct: byGroup.employee.pct, shares: byGroup.employee.shares, color: "#c27803" },
            { label: "Unallocated ESOP Pool", pct: byGroup.pool.pct, shares: byGroup.pool.shares, color: "#94a3b8" },
            ...(byGroup.advisor.pct > 0
              ? [{ label: "Advisors", pct: byGroup.advisor.pct, shares: byGroup.advisor.shares, color: "#6366f1" }]
              : []),
          ]}
        />
      </Card>

      {/* Stakeholder Ownership Register */}
      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
          <h3 className="text-sm font-semibold tracking-tight">Stakeholder Ownership Register</h3>
          <span className="text-xs font-num text-[#787670] dark:text-[#8c96a2]">{cap.holdings.length} holders</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670] dark:text-[#76808c]">
              <tr>
                <th className="px-6 py-3.5 font-medium">Stakeholder</th>
                <th className="px-4 py-3.5 font-medium">Category</th>
                <th className="px-4 py-3.5 font-medium text-right">Issued Shares</th>
                <th className="px-4 py-3.5 font-medium text-right">FD Shares</th>
                <th className="px-4 py-3.5 font-medium text-right">FD Ownership</th>
                <th className="px-6 py-3.5 font-medium text-right">Invested Capital</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {cap.holdings.map((h) => (
                <tr key={`${h.holder}-${h.holderType}`} className="hover:bg-[#f8f7f4]/80 dark:hover:bg-white/[0.025] transition-colors">
                  <td className="px-6 py-3.5 font-medium text-[#141413] dark:text-[#f5f4f0]">{h.holder}</td>
                  <td className="px-4 py-3.5">
                    <Badge tone={h.holderType === "founder" ? "blue" : h.holderType === "investor" ? "violet" : h.holderType === "employee" ? "emerald" : "neutral"}>
                      {HOLDER_TYPE_LABEL[h.holderType] ?? h.holderType}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-right font-num text-xs text-[#52514c] dark:text-[#98a1ab]">
                    {fmtNum(h.issuedShares)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-num text-xs font-medium">{fmtNum(h.fdShares)}</td>
                  <td className="px-4 py-3.5 text-right font-num text-xs font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                    {fmtPct(h.fdPct)}
                  </td>
                  <td className="px-6 py-3.5 text-right font-num text-xs text-[#52514c] dark:text-[#98a1ab]">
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
        <div className="px-6 py-5 border-b border-black/[0.06] dark:border-white/[0.07] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold tracking-tight">Securities &amp; Instruments Ledger</h3>
              <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
                Click any column header to sort, or click any row to open the Slide-Over Instrument Inspector Drawer.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-[#8c8a84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search holder, series, class…"
                className="pl-8.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["all", "equity", "ccps", "ccd", "isafe", "esop_pool", "esop_grant", "phantom", "rev_share"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterKind(k)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  filterKind === k
                    ? "bg-[#141413] text-white dark:bg-[#f5f4f0] dark:text-[#0a0c0f]"
                    : "bg-[#f2f0eb] text-[#52514c] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-[#a8b0ba] dark:hover:bg-white/[0.1]"
                }`}
              >
                {k === "all" ? `All (${instruments.length})` : KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670] dark:text-[#76808c]">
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
                          className={`inline-flex items-center gap-1 hover:text-[#141413] dark:hover:text-[#f5f4f0] transition cursor-pointer ${
                            isRight ? "flex-row-reverse" : ""
                          }`}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-[#0f766e] dark:text-[#2dd4bf]" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="h-3 w-3 text-[#0f766e] dark:text-[#2dd4bf]" />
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
                  <td colSpan={6} className="px-6 py-10 text-center text-[#787670]">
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
                      className="hover:bg-[#f8f7f4]/90 dark:hover:bg-white/[0.03] transition-colors cursor-pointer group"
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
                            className="rounded-lg p-1.5 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#0f766e] dark:hover:text-[#2dd4bf] cursor-pointer"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            aria-label={`Edit ${r.holder}`}
                            className="rounded-lg p-1.5 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#141413] dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === r.id}
                            onClick={() => handleDelete(r.id, r.holder)}
                            aria-label={`Delete ${r.holder}`}
                            className="rounded-lg p-1.5 text-[#787670] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer disabled:opacity-40"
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
          <Drawer.Content className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-[#ffffff] dark:bg-[#11151b] border-l border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col focus:outline-none">
            {inspectedRow && (
              <>
                <div className="px-6 py-5 border-b border-black/[0.07] dark:border-white/[0.08] flex items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={KIND_TONE[inspectedRow.kind] ?? "neutral"}>
                        {KIND_LABEL[inspectedRow.kind] ?? inspectedRow.kind}
                      </Badge>
                      <Badge tone="neutral">
                        {HOLDER_TYPE_LABEL[inspectedRow.holderType] ?? inspectedRow.holderType}
                      </Badge>
                    </div>
                    <Drawer.Title className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] truncate">
                      {inspectedRow.holder}
                    </Drawer.Title>
                    <Drawer.Description className="text-xs text-[#787670] dark:text-[#8c96a2]">
                      {inspectedRow.series} {inspectedRow.issueDate ? `· Issued ${inspectedRow.issueDate}` : ""}
                    </Drawer.Description>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedRow(null)}
                    aria-label="Close inspector"
                    className="rounded-lg p-1.5 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#787670]">Shares / Units</p>
                      <p className="mt-1 font-num text-lg font-semibold text-[#141413] dark:text-[#f5f4f0]">
                        {inspectedRow.shares > 0 ? fmtNum(inspectedRow.shares) : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#787670]">FD Ownership</p>
                      <p className="mt-1 font-num text-lg font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                        {inspectedRow.fdPct > 0 ? fmtPct(inspectedRow.fdPct, 2) : "Non-FD"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#787670]">Invested / Principal</p>
                      <p className="mt-1 font-num text-lg font-semibold text-[#141413] dark:text-[#f5f4f0]">
                        {inspectedRow.investedInr > 0 ? fmtInrCompact(inspectedRow.investedInr) : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#787670]">As-Converted Shares</p>
                      <p className="mt-1 font-num text-lg font-semibold text-[#141413] dark:text-[#f5f4f0]">
                        {inspectedRow.fdShares > 0 ? fmtNum(inspectedRow.fdShares) : "—"}
                      </p>
                    </div>
                  </div>

                  {/* Vesting Breakdown for ESOP / Phantom */}
                  {(inspectedRow.kind === "esop_grant" || inspectedRow.kind === "phantom") && inspectedRow.shares > 0 && (
                    <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#141413] dark:text-[#f5f4f0]">Vesting Progress</span>
                        <span className="font-num font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                          {Math.round((inspectedRow.vestedShares / inspectedRow.shares) * 100)}% vested
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0f766e] dark:bg-[#14b8a6]"
                          style={{ width: `${Math.min(100, (inspectedRow.vestedShares / inspectedRow.shares) * 100)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] font-num text-[#787670]">
                        <span>Vested: {fmtNum(inspectedRow.vestedShares)}</span>
                        <span>Unvested: {fmtNum(Math.max(0, inspectedRow.shares - inspectedRow.vestedShares))}</span>
                        <span>Strike: {fmtInr(inspectedRow.strikeInr)}</span>
                      </div>
                    </div>
                  )}

                  {/* Instrument-Specific Contractual Terms */}
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] p-4 space-y-2.5 text-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#787670]">
                      Economic &amp; Preference Terms
                    </p>
                    {inspectedRow.kind === "ccps" && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Liquidation Preference</span>
                          <span className="font-medium">{inspectedRow.liqMultiple}x</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Participation</span>
                          <span className="font-sans font-medium">
                            {inspectedRow.participating
                              ? inspectedRow.participationCapMultiple > 0
                                ? `Participating (${inspectedRow.participationCapMultiple}x cap)`
                                : "Participating (Uncapped)"
                              : "Non-Participating"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Seniority Rank</span>
                          <span className="font-medium">Rank {inspectedRow.seniority}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Conversion Ratio</span>
                          <span className="font-medium">{inspectedRow.conversionRatio}:1</span>
                        </div>
                      </div>
                    )}
                    {(inspectedRow.kind === "ccd" || inspectedRow.kind === "isafe") && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Valuation Cap</span>
                          <span className="font-medium">
                            {inspectedRow.capInr > 0 ? fmtInrCompact(inspectedRow.capInr) : "Uncapped"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Conversion Discount</span>
                          <span className="font-medium">{inspectedRow.discountPct}%</span>
                        </div>
                        {inspectedRow.kind === "ccd" && (
                          <>
                            <div className="flex justify-between">
                              <span className="font-sans text-[#787670]">Simple Interest</span>
                              <span className="font-medium">{inspectedRow.interestPct}% p.a.</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-sans text-[#787670]">Accrued Duration</span>
                              <span className="font-medium">{inspectedRow.accruedYears} years</span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                    {inspectedRow.kind === "rev_share" && (
                      <div className="space-y-1.5 font-num">
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Repayment Cap</span>
                          <span className="font-medium">{inspectedRow.liqMultiple}x</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Repaid to Date</span>
                          <span className="font-medium">{fmtInrCompact(inspectedRow.paidToDateInr)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-[#787670]">Remaining Obligation</span>
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {fmtInrCompact(Math.max(0, inspectedRow.investedInr * inspectedRow.liqMultiple - inspectedRow.paidToDateInr))}
                          </span>
                        </div>
                      </div>
                    )}
                    {(inspectedRow.kind === "equity" || inspectedRow.kind === "esop_pool") && (
                      <p className="text-[#52514c] dark:text-[#a8b0ba]">
                        Standard equity / reserve class · Face Value {fmtInr(startup.faceValueInr)} per share.
                      </p>
                    )}
                    {(inspectedRow.kind === "esop_grant" || inspectedRow.kind === "phantom") && (
                      <p className="text-[#52514c] dark:text-[#a8b0ba]">
                        Exercise / base strike price: {fmtInr(inspectedRow.strikeInr)} ·{" "}
                        {inspectedRow.kind === "phantom" ? "Cash-settled appreciation right" : "Equity-settled ESOP option grant"}.
                      </p>
                    )}
                  </div>

                  {/* AES-256-GCM Encrypted Notes Panel */}
                  <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#787670]">
                        Confidential Register Notes
                      </span>
                      <Badge tone="emerald">
                        <Lock className="h-2.5 w-2.5" />
                        AES-256-GCM
                      </Badge>
                    </div>
                    <p className="text-xs text-[#3b3a36] dark:text-[#c7cdd6] leading-relaxed">
                      {inspectedRow.notes || "No confidential register notes attached to this security."}
                    </p>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2">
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
                    Edit Instrument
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
        title={editingId ? "Edit Security / Instrument" : "Add Security / Instrument"}
        description="Persists to DB, updates the SHA-256 audit chain, and immediately recomputes dilution and exit waterfalls."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Stakeholder Name">
              <Input
                required
                value={form.holder}
                onChange={(e) => setForm({ ...form, holder: e.target.value })}
                placeholder="e.g. Sahyadri Seed Fund (synthetic)"
              />
            </Field>
            <Field label="Stakeholder Type">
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
            <Field label="Instrument Kind">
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
              </Select>
            </Field>
            <Field label="Series / Class Label">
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
              <Field label={form.kind === "phantom" ? "Phantom Units" : "Number of Shares / Options"}>
                <Input type="number" min={0} step="1" value={form.shares} onChange={(e) => setForm({ ...form, shares: e.target.value })} />
              </Field>
            )}
            {(form.kind === "esop_grant" || form.kind === "phantom") && (
              <Field label="Vested Options / Units" hint="Must not exceed total granted shares">
                <Input type="number" min={0} step="1" value={form.vestedShares} onChange={(e) => setForm({ ...form, vestedShares: e.target.value })} />
              </Field>
            )}
            {(form.kind === "ccps" || form.kind === "ccd" || form.kind === "isafe" || form.kind === "rev_share" || form.kind === "equity") && (
              <Field label="Invested / Principal Amount (INR)">
                <Input type="number" min={0} step="1000" value={form.investedInr} onChange={(e) => setForm({ ...form, investedInr: e.target.value })} />
              </Field>
            )}
            {(form.kind === "esop_grant" || form.kind === "phantom") && (
              <Field label="Strike / Base Price (INR)">
                <Input type="number" min={0} step="0.5" value={form.strikeInr} onChange={(e) => setForm({ ...form, strikeInr: e.target.value })} />
              </Field>
            )}
          </div>

          {form.kind === "ccps" && (
            <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.07] dark:border-white/[0.08] p-4 space-y-3">
              <p className="text-xs font-semibold">CCPS Preference &amp; Conversion Terms</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="Conv. Ratio">
                  <Input type="number" min={0.1} step="0.1" value={form.conversionRatio} onChange={(e) => setForm({ ...form, conversionRatio: e.target.value })} />
                </Field>
                <Field label="Liq. Multiple (x)">
                  <Input type="number" min={0} step="0.25" value={form.liqMultiple} onChange={(e) => setForm({ ...form, liqMultiple: e.target.value })} />
                </Field>
                <Field label="Seniority Rank" hint="1 = most senior">
                  <Input type="number" min={1} max={10} step="1" value={form.seniority} onChange={(e) => setForm({ ...form, seniority: e.target.value })} />
                </Field>
                <Field label="Part. Cap (x)" hint="0 = uncapped">
                  <Input type="number" min={0} step="0.5" value={form.participationCapMultiple} onChange={(e) => setForm({ ...form, participationCapMultiple: e.target.value })} />
                </Field>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#52514c] dark:text-[#a8b0ba] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.participating}
                  onChange={(e) => setForm({ ...form, participating: e.target.checked })}
                  className="rounded border-black/20"
                />
                Participating preference (receives preference + pro-rata residual up to cap)
              </label>
            </div>
          )}

          {(form.kind === "ccd" || form.kind === "isafe") && (
            <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.07] dark:border-white/[0.08] p-4 grid grid-cols-2 gap-3">
              <Field label="Valuation Cap (INR)" hint="0 = uncapped">
                <Input type="number" min={0} step="100000" value={form.capInr} onChange={(e) => setForm({ ...form, capInr: e.target.value })} />
              </Field>
              <Field label="Conversion Discount (%)">
                <Input type="number" min={0} max={90} step="1" value={form.discountPct} onChange={(e) => setForm({ ...form, discountPct: e.target.value })} />
              </Field>
              {form.kind === "ccd" && (
                <>
                  <Field label="Annual Simple Interest (%)">
                    <Input type="number" min={0} max={50} step="0.5" value={form.interestPct} onChange={(e) => setForm({ ...form, interestPct: e.target.value })} />
                  </Field>
                  <Field label="Accrued Years">
                    <Input type="number" min={0} max={20} step="0.25" value={form.accruedYears} onChange={(e) => setForm({ ...form, accruedYears: e.target.value })} />
                  </Field>
                </>
              )}
            </div>
          )}

          {form.kind === "rev_share" && (
            <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.07] dark:border-white/[0.08] p-4 grid grid-cols-2 gap-3">
              <Field label="Repayment Cap Multiple (x)">
                <Input type="number" min={1} step="0.1" value={form.liqMultiple} onChange={(e) => setForm({ ...form, liqMultiple: e.target.value })} />
              </Field>
              <Field label="Repaid To Date (INR)">
                <Input type="number" min={0} step="100000" value={form.paidToDateInr} onChange={(e) => setForm({ ...form, paidToDateInr: e.target.value })} />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Issue Date">
              <Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
            </Field>
            <Field label="Confidential Notes (AES-256-GCM encrypted)">
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional synthetic terms or register notes" />
            </Field>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.07]">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save Changes" : "Add Instrument"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
