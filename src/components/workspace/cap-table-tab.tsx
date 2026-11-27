"use client";

import { useMemo, useState } from "react";
import { Download, Edit3, Plus, Trash2 } from "lucide-react";
import { buildCapTable } from "@/lib/domain/captable";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import type { InstrumentRow, StartupRow } from "@/lib/queries";
import { fmtInr, fmtInrCompact, fmtNum, fmtPct, HOLDER_TYPE_LABEL, KIND_LABEL } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { OwnershipSvgBar } from "@/components/ui/equity-charts";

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

export function CapTableTab({ startup, instruments, onRefresh }: Props) {
  const [filterKind, setFilterKind] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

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
    const groups = { founder: 0, investor: 0, employee: 0, pool: 0, advisor: 0 };
    for (const h of cap.holdings) {
      groups[h.holderType] += h.fdPct;
    }
    return groups;
  }, [cap]);

  const filteredRows = useMemo(
    () => (filterKind === "all" ? instruments : instruments.filter((i) => i.kind === filterKind)),
    [instruments, filterKind],
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setFeedback(null);
    setModalOpen(true);
  };

  const openEdit = (row: InstrumentRow) => {
    setEditingId(row.id);
    setForm(fromRow(row));
    setFeedback(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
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
      setFeedback({ tone: "ok", msg: editingId ? "Instrument updated and audit-logged." : "Instrument recorded in cap table." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, holder: string) => {
    if (!window.confirm(`Remove instrument for "${holder}"? This immediately updates dilution and waterfall models.`)) return;
    setDeletingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/instruments/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        throw new Error(j.error ?? "Delete failed");
      }
      await onRefresh();
      setFeedback({ tone: "ok", msg: `Removed instrument for ${holder}.` });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Delete failed" });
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
  };

  const headroomPct = startup.authorisedShares > 0 ? Math.min(100, (cap.totalFd / startup.authorisedShares) * 100) : 0;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-medium border ${
            feedback.tone === "ok"
              ? "bg-emerald-50/90 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50/90 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Executive Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            Fully Diluted Shares
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">{fmtNum(cap.totalFd)}</p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2] font-num">
            Issued {fmtNum(cap.totalIssued)} · FV {fmtInr(startup.faceValueInr)}
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
              Authorised Capital
            </p>
            <span className="text-xs font-num font-medium text-[#52514c] dark:text-[#a8b0ba]">{fmtPct(headroomPct, 1)}</span>
          </div>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            {fmtNum(startup.authorisedShares)}
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full ${headroomPct > 85 ? "bg-amber-600" : "bg-[#0f766e] dark:bg-[#14b8a6]"}`}
              style={{ width: `${headroomPct}%` }}
            />
          </div>
        </Card>

        <Card className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] dark:text-[#76808c]">
            ESOP Pool Breakdown
          </p>
          <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
            {fmtNum(cap.totalEsopPool)}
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
            {cap.unconvertedNotesInr > 0 ? fmtInrCompact(cap.unconvertedNotesInr) : "₹0"}
          </p>
          <p className="mt-1.5 text-xs text-[#787670] dark:text-[#8c96a2] font-num">
            {cap.unconvertedNotes.length} note(s) · {fmtNum(cap.phantomUnits)} phantom · {fmtInrCompact(cap.revShareRemainingInr)} RBF
          </p>
        </Card>
      </div>

      {/* Prominent SVG Ownership Breakdown Chart */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">Fully Diluted Ownership Split</h2>
            <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
              Equity, CCPS (as-converted), ESOP Grants, and Unallocated ESOP Pool. Unconverted CCD/iSAFE notes and cash-settled phantom units are tracked separately.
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

        <OwnershipSvgBar
          height={16}
          ariaLabel="Fully diluted ownership distribution"
          segments={[
            { label: "Founders", pct: byGroup.founder, color: "#0f766e" },
            { label: "Investors (CCPS)", pct: byGroup.investor, color: "#334155" },
            { label: "Employees & Grants", pct: byGroup.employee, color: "#c27803" },
            { label: "Unallocated ESOP Pool", pct: byGroup.pool, color: "#b8b4ab" },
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

      {/* Securities & Instruments Ledger */}
      <Card className="overflow-hidden">
        <div className="px-6 py-5 border-b border-black/[0.06] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Securities &amp; Instruments Ledger</h3>
            <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
              Full CRUD across Equity, CCPS, CCD, iSAFE, ESOP Pool/Grants, Phantom units, and Revenue-Share contracts.
            </p>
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
              <tr>
                <th className="px-6 py-3 font-medium">Holder &amp; Series</th>
                <th className="px-3 py-3 font-medium">Instrument</th>
                <th className="px-3 py-3 font-medium text-right">Shares / Units</th>
                <th className="px-3 py-3 font-medium text-right">Invested / Principal</th>
                <th className="px-3 py-3 font-medium">Key Terms</th>
                <th className="px-6 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-[#787670]">
                    No instruments match this filter. Click &ldquo;Add Instrument&rdquo; to record one.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#f8f7f4]/80 dark:hover:bg-white/[0.025]">
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-[#141413] dark:text-[#f5f4f0]">{r.holder}</div>
                      <div className="text-[11px] text-[#787670] dark:text-[#8c96a2]">
                        {r.series} {r.issueDate ? `· ${r.issueDate}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge tone={KIND_TONE[r.kind] ?? "neutral"}>{KIND_LABEL[r.kind] ?? r.kind}</Badge>
                    </td>
                    <td className="px-3 py-3.5 text-right font-num">
                      <div className="font-medium">{r.shares > 0 ? fmtNum(r.shares) : "—"}</div>
                      {r.kind === "esop_grant" && (
                        <div className="text-[11px] text-[#0f766e] dark:text-[#2dd4bf]">
                          {fmtNum(r.vestedShares)} vested ({r.shares > 0 ? Math.round((r.vestedShares / r.shares) * 100) : 0}%)
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-right font-num font-medium">
                      {r.investedInr > 0 ? fmtInrCompact(r.investedInr) : "—"}
                    </td>
                    <td className="px-3 py-3.5 text-[#52514c] dark:text-[#a8b0ba] max-w-xs">
                      {r.kind === "ccps" && (
                        <span>
                          {r.liqMultiple}x {r.participating ? (r.participationCapMultiple > 0 ? `participating (${r.participationCapMultiple}x cap)` : "participating") : "non-participating"} · Rank {r.seniority} · Conv {r.conversionRatio}:1
                        </span>
                      )}
                      {r.kind === "ccd" && (
                        <span>
                          {r.interestPct}% simple p.a. ({r.accruedYears}y) · {r.discountPct}% disc {r.capInr > 0 ? `· Cap ${fmtInrCompact(r.capInr)}` : ""}
                        </span>
                      )}
                      {r.kind === "isafe" && (
                        <span>
                          {r.capInr > 0 ? `Cap ${fmtInrCompact(r.capInr)}` : "Uncapped"} {r.discountPct > 0 ? `· ${r.discountPct}% discount` : ""}
                        </span>
                      )}
                      {(r.kind === "esop_grant" || r.kind === "phantom") && (
                        <span>
                          Strike / Base: {fmtInr(r.strikeInr)} {r.kind === "phantom" ? "· Cash-settled" : ""}
                        </span>
                      )}
                      {r.kind === "rev_share" && (
                        <span>
                          {r.liqMultiple}x cap · Repaid {fmtInrCompact(r.paidToDateInr)} · Due {fmtInrCompact(Math.max(0, r.investedInr * r.liqMultiple - r.paidToDateInr))}
                        </span>
                      )}
                      {(r.kind === "equity" || r.kind === "esop_pool") && (
                        <span className="text-[#8c8a84]">{r.notes || "Standard class"}</span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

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
