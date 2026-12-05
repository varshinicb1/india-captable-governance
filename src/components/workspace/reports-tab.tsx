"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BookCheck, FileDown, FileSpreadsheet, FolderArchive, Mail, Plus, Presentation, Trash2, Users } from "lucide-react";
import type { InstrumentRow, StartupRow } from "@/lib/queries";
import type { Instrument } from "@/lib/domain/types";
import type { LedgerEvent } from "@/lib/registers/registers";
import type { FilingPack } from "@/lib/filings/packs";
import type { StakeholderRecord } from "./registers-tab";
import type { ShareLinkWithState } from "./dataroom-tab";
import { buildCapTable } from "@/lib/domain/captable";
import { buildRegisters } from "@/lib/registers/registers";
import { buildShareholdingPattern } from "@/lib/reports/shareholding";
import { buildCapTableWorkbook } from "@/lib/reports/captable-workbook";
import { buildXlsx } from "@/lib/reports/xlsx-writer";
import { applicableItems, closingProgress, type ClosingPhase, type ClosingState } from "@/lib/reports/closing";
import { buildZip } from "@/lib/onboarding/kit-files";
import { fmtInrCompact, fmtNum } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import type { ShareholdingExport } from "@/lib/reports/shareholding-export";
import { useMoney } from "@/jurisdictions/react";
import { logGeneratedDocument } from "@/lib/audit/client";

interface Round {
  id: string;
  name: string;
  state: ClosingState;
  updatedAt: string;
}

interface VaultFile {
  id: string;
  name: string;
  category: string;
}

const PHASES: ClosingPhase[] = ["Before signing", "Signing", "Allotment", "After allotment"];

function save(name: string, data: Blob | Uint8Array, type: string) {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const today = () => new Date().toISOString().slice(0, 10);

export function ReportsTab({
  startup,
  instruments,
  domainInstruments,
  events,
  stakeholders,
  filings,
  shareLinks,
}: {
  startup: StartupRow;
  instruments: InstrumentRow[];
  domainInstruments: Instrument[];
  events: LedgerEvent[];
  stakeholders: StakeholderRecord[];
  filings: FilingPack[];
  shareLinks: ShareLinkWithState[];
}) {
  const { compact: fmtInrCompact, number: fmtNum } = useMoney();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [meetingLabel, setMeetingLabel] = useState(`Board meeting, ${new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`);
  const [certify, setCertify] = useState(true);
  const [newRound, setNewRound] = useState("");
  const [newForeign, setNewForeign] = useState(false);
  const [roundId, setRoundId] = useState<string>("");

  const company = { name: startup.name, cin: startup.cin, faceValueInr: startup.faceValueInr, city: startup.city, state: startup.state };
  const cap = useMemo(() => buildCapTable(domainInstruments), [domainInstruments]);
  const pattern = useMemo(() => buildShareholdingPattern(domainInstruments, stakeholders), [domainInstruments, stakeholders]);
  const fileName = (ext: string, what: string) => `${startup.slug}-${what}-${today()}.${ext}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/startups/${startup.slug}/reports`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { rounds: Round[]; schedule: unknown; canEdit: boolean } | null) => {
        if (!live || !j) return;
        setRounds(j.rounds);
        setCanEdit(j.canEdit);
        setScheduled(Boolean(j.schedule));
        if (j.rounds[0]) setRoundId(j.rounds[0].id);
      })
      .catch(() => {});
    fetch(`/api/startups/${startup.slug}/files`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { files: VaultFile[] } | null) => {
        if (live && j) setFiles(j.files);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [startup.slug]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  /** One click: the server records the export on the audit trail, then the PDF is drawn here on letterhead. */
  const exportPattern = () =>
    run("pattern", async () => {
      const res = await fetch(`/api/startups/${startup.slug}/reports`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "exportShareholding" }),
      });
      const j = (await res.json().catch(() => ({}))) as { export?: ShareholdingExport; error?: string };
      if (!res.ok || !j.export) throw new Error(j.error ?? "Couldn't export the shareholding pattern.");
      const { buildShareholdingPatternPdf } = await import("@/lib/reports/shareholding-pdf");
      const blob = await buildShareholdingPatternPdf(j.export);
      save(`${startup.slug}-shareholding-pattern-${j.export.asOf}.pdf`, blob, "application/pdf");
      // Fingerprint of the exact file, so a copy can later be matched to this export.
      const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
      const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      void fetch(`/api/startups/${startup.slug}/reports`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "exportShareholdingHash", exportRef: j.export.exportRef, sha256 }),
      }).catch(() => undefined);
      toast.success(
        j.export.signatoriesFromRegister
          ? `Exported as on ${j.export.asOfLabel}. Recorded in the audit trail.`
          : `Exported as on ${j.export.asOfLabel} with blank director lines. Add directors on the Secretarial desk to print their names.`,
      );
    });

  const workbook = () => buildXlsx(buildCapTableWorkbook({ company, instruments: domainInstruments, profiles: stakeholders, asOf: today() }));

  const downloadXlsx = () =>
    run("xlsx", async () => {
      const book = workbook();
      await logGeneratedDocument({ kind: "cap_table_xlsx", title: `Cap table as on ${today()}`, format: "xlsx", startupSlug: startup.slug, asOf: today(), content: new Blob([book as BlobPart]) });
      save(fileName("xlsx", "cap-table"), book, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      toast.success("Excel cap table downloaded. Totals and percentages are live formulas.");
    });

  const downloadBoardPack = () =>
    run("board", async () => {
      const { buildBoardPackPdf } = await import("@/lib/reports/pdf");
      const raised = instruments.reduce((a, i) => a + (i.investedInr || 0), 0);
      const openFilings = filings.filter((f) => f.status !== "filed");
      const openQ = await fetch(`/api/startups/${startup.slug}/dataroom`)
        .then((r) => (r.ok ? (r.json() as Promise<{ questions: { answer: string | null }[] }>) : null))
        .then((j) => (j ? j.questions.filter((q) => !q.answer).length : null))
        .catch(() => null);
      const blob = await buildBoardPackPdf({
        company,
        asOf: today(),
        meetingLabel: meetingLabel.trim() || "Board meeting",
        cap,
        pattern,
        filings,
        kpis: [
          { label: "Latest valuation", value: fmtInrCompact(startup.latestValuationInr) },
          { label: "Total invested to date", value: fmtInrCompact(raised) },
          { label: "Fully diluted shares", value: fmtNum(cap.totalFd) },
          { label: "ESOP pool (granted + unallocated)", value: `${fmtNum(cap.totalEsopPool)} (${fmtNum(cap.unallocatedPool)} unallocated)` },
          { label: "Shareholders", value: fmtNum(cap.holdings.filter((h) => h.issuedShares > 0).length) },
          { label: "Open filings", value: `${openFilings.length}${openFilings.some((f) => f.urgency === "overdue") ? " (some overdue)" : ""}` },
        ],
        dataRoom: { activeLinks: shareLinks.filter((l) => l.state === "active").length, openQuestions: openQ },
      });
      await logGeneratedDocument({ kind: "board_pack", title: `${meetingLabel.trim() || "Board meeting"} pack`, format: "pdf", startupSlug: startup.slug, asOf: today(), content: blob });
      save(fileName("pdf", "board-pack"), blob, "application/pdf");
      toast.success("Board pack downloaded.");
    });

  const downloadRegisters = () =>
    run("registers", async () => {
      const { buildRegistersBookPdf } = await import("@/lib/reports/pdf");
      const registers = buildRegisters({ company, events, instruments, stakeholders });
      const blob = await buildRegistersBookPdf({ company, asOf: today(), registers, certify });
      await logGeneratedDocument({ kind: "registers_book", title: `Statutory registers as on ${today()}`, format: "pdf", startupSlug: startup.slug, asOf: today(), content: blob });
      save(fileName("pdf", "statutory-registers"), blob, "application/pdf");
      toast.success("Registers book downloaded.");
    });

  const toggleSchedule = () =>
    run("schedule", async () => {
      const res = await fetch(`/api/startups/${startup.slug}/reports`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "schedule", enabled: !scheduled }),
      });
      if (!res.ok) throw new Error("Could not change the monthly report.");
      setScheduled(!scheduled);
      toast.success(!scheduled ? "You'll get this report by email once a month." : "Monthly report turned off.");
    });

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/startups/${startup.slug}/reports`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await res.json()) as { round?: Round; error?: string; deletedId?: string };
    if (!res.ok) throw new Error(j.error ?? "Could not save.");
    return j;
  };

  const createRound = (e: React.FormEvent) => {
    e.preventDefault();
    void run("round", async () => {
      const j = await post({ action: "createRound", name: newRound.trim(), foreignInvestor: newForeign });
      setRounds((r) => [j.round!, ...r]);
      setRoundId(j.round!.id);
      setNewRound("");
      toast.success("Closing checklist started.");
    });
  };

  const round = rounds.find((r) => r.id === roundId) ?? null;
  const replace = (r: Round) => setRounds((all) => all.map((x) => (x.id === r.id ? r : x)));

  const setItem = (itemId: string, done: boolean, fileId?: string | null) =>
    run(`item:${itemId}`, async () => {
      const j = await post({ action: "setItem", roundId, itemId, done, fileId: fileId === undefined ? undefined : fileId });
      replace(j.round!);
    });

  const removeRound = () =>
    run("delete", async () => {
      await post({ action: "deleteRound", roundId });
      const rest = rounds.filter((r) => r.id !== roundId);
      setRounds(rest);
      setRoundId(rest[0]?.id ?? "");
    });

  const downloadBinder = () =>
    run("binder", async () => {
      if (!round) return;
      const items = applicableItems(round.state.foreignInvestor);
      const enc = new TextEncoder();
      const entries: { name: string; data: Uint8Array }[] = [];
      const index: string[] = ["No,Phase,Document,Status,Done on,File"];
      let n = 0;
      for (const item of items) {
        n++;
        const st = round.state.items[item.id];
        const file = st?.fileId ? files.find((f) => f.id === st.fileId) : undefined;
        let saved = "";
        if (file) {
          const res = await fetch(`/api/files/${file.id}/download`);
          if (res.ok) {
            saved = `${String(n).padStart(2, "0")} ${item.label.replace(/[\\/:*?"<>|]/g, " ").slice(0, 60)} - ${file.name}`;
            entries.push({ name: `documents/${saved}`, data: new Uint8Array(await res.arrayBuffer()) });
          }
        }
        const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;
        index.push([n, csv(item.phase), csv(item.label), st?.done ? "Done" : "Open", st?.doneOn ?? "", csv(saved)].join(","));
      }
      entries.unshift({ name: "00 Closing index.csv", data: enc.encode("﻿" + index.join("\r\n")) });
      entries.push({ name: "Cap table after closing.xlsx", data: workbook() });
      save(`${startup.slug}-${round.name.replace(/[^\w-]+/g, "-")}-closing-binder.zip`, buildZip(entries), "application/zip");
      toast.success(`Closing binder downloaded with ${entries.length - 2} document(s).`);
    });

  const progress = round ? closingProgress(round.state) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5 space-y-3 flex flex-col">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-accent" /> Excel cap table
          </h3>
          <p className="text-xs text-fg-muted flex-1">
            Holders, classes, instruments, shareholding pattern and notes. Totals and percentages are live formulas.
          </p>
          <Button size="sm" disabled={busy === "xlsx"} onClick={downloadXlsx}>
            Download .xlsx
          </Button>
        </Card>
        <Card className="p-5 space-y-3 flex flex-col">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Presentation className="h-4 w-4 text-accent" /> Board pack
          </h3>
          <Field label="Meeting">
            <Input value={meetingLabel} onChange={(e) => setMeetingLabel(e.target.value)} maxLength={80} />
          </Field>
          <p className="text-xs text-fg-muted flex-1">Key numbers, cap table, shareholding pattern, open filings and data-room status.</p>
          <Button size="sm" disabled={busy === "board"} onClick={downloadBoardPack}>
            {busy === "board" ? "Preparing…" : "Download PDF"}
          </Button>
        </Card>
        <Card className="p-5 space-y-3 flex flex-col">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <BookCheck className="h-4 w-4 text-accent" /> Registers book
          </h3>
          <p className="text-xs text-fg-muted flex-1">Members, allotments, transfers, options and debentures in one inspection-ready PDF.</p>
          <label className="flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
            <input type="checkbox" checked={certify} onChange={(e) => setCertify(e.target.checked)} />
            Add &quot;certified true copy&quot; block on every page
          </label>
          <Button size="sm" disabled={busy === "registers"} onClick={downloadRegisters}>
            {busy === "registers" ? "Preparing…" : "Download PDF"}
          </Button>
        </Card>
        <Card className="p-5 space-y-3 flex flex-col">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Mail className="h-4 w-4 text-accent" /> Monthly email
          </h3>
          <p className="text-xs text-fg-muted flex-1">
            A cap table and data-room summary sent to you on the first run each month. Only to your own sign-in email.
          </p>
          <Button size="sm" variant={scheduled ? "secondary" : "primary"} disabled={busy === "schedule"} onClick={toggleSchedule}>
            {scheduled ? "Turn off" : "Email me monthly"}
          </Button>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              Shareholding pattern
            </h4>
            <p className="text-xs text-fg-muted mt-0.5">
              Promoters, investors by type and residence, and employee schemes, as banks and the annual return ask for it. The export is dated today, printed on
              your letterhead with a signature block for each director, and logged in the audit trail.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-fg-muted font-num">{fmtNum(pattern.totalIssued)} issued shares</span>
            <Button size="sm" onClick={exportPattern} disabled={busy === "pattern"}>
              <FileDown className="h-3.5 w-3.5" aria-hidden />
              {busy === "pattern" ? "Preparing…" : "Export on letterhead"}
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-surface-subtle text-xs text-fg-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 font-medium text-right">Holders</th>
                <th className="px-4 py-2.5 font-medium text-right">Issued shares</th>
                <th className="px-4 py-2.5 font-medium text-right">Issued %</th>
                <th className="px-4 py-2.5 font-medium text-right">Fully diluted %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {pattern.rows.map((r) => (
                <tr key={r.category}>
                  <td className="px-4 py-2.5">
                    <span className="font-medium">{r.label}</span>
                    <span className="block text-fg-muted">{r.group}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">{r.holders}</td>
                  <td className="px-4 py-2.5 text-right">{fmtNum(r.issuedShares)}</td>
                  <td className="px-4 py-2.5 text-right">{(r.issuedPct * 100).toFixed(2)}%</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{(r.fdPct * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pattern.unknownResidence.length > 0 && (
          <p className="px-6 py-3 text-xs text-fg-muted border-t border-line">
            Residence not recorded for {pattern.unknownResidence.length} holder(s), counted as resident. Complete them on the Registers tab.
          </p>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FolderArchive className="h-4 w-4 text-accent" />
              Round closing checklist
            </h4>
            <p className="text-xs text-fg-muted mt-0.5">
              The documents every Indian priced round ends with. Link each to a file in the vault, then download the closing binder.
            </p>
          </div>
          {progress && (
            <Badge tone={progress.done === progress.total ? "emerald" : "neutral"}>
              {progress.done} of {progress.total} done
            </Badge>
          )}
        </div>

        <div className="px-6 py-4 flex flex-col lg:flex-row gap-3 lg:items-end border-b border-line">
          {rounds.length > 0 && (
            <Field label="Round">
              <Select value={roundId} onChange={(e) => setRoundId(e.target.value)}>
                {rounds.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {canEdit && (
            <form onSubmit={createRound} className="flex flex-col sm:flex-row gap-2 sm:items-end flex-1">
              <Field label="New round">
                <Input value={newRound} onChange={(e) => setNewRound(e.target.value)} placeholder="e.g. Seed CCPS 2026" maxLength={80} required />
              </Field>
              <label className="flex items-center gap-2 text-xs text-fg-secondary cursor-pointer sm:pb-2.5">
                <input type="checkbox" checked={newForeign} onChange={(e) => setNewForeign(e.target.checked)} />
                Has a foreign investor
              </label>
              <Button type="submit" size="sm" variant="secondary" disabled={busy === "round" || !newRound.trim()}>
                <Plus className="h-3.5 w-3.5" /> Start checklist
              </Button>
            </form>
          )}
          {round && (
            <div className="flex gap-2">
              <Button size="sm" disabled={busy === "binder"} onClick={downloadBinder}>
                <FolderArchive className="h-3.5 w-3.5" />
                {busy === "binder" ? "Building…" : "Closing binder (.zip)"}
              </Button>
              {canEdit && (
                <Button size="sm" variant="ghost" aria-label="Delete this checklist" disabled={busy === "delete"} onClick={removeRound}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {!round ? (
          <p className="px-6 py-6 text-xs text-fg-muted">
            {canEdit ? "Start a checklist for your next round above." : "No closing checklists yet."}
          </p>
        ) : (
          <div className="divide-y divide-line/60">
            {PHASES.map((phase) => {
              const items = applicableItems(round.state.foreignInvestor).filter((i) => i.phase === phase);
              return (
                <div key={phase} className="px-6 py-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">{phase}</p>
                  <ul className="space-y-2">
                    {items.map((item) => {
                      const st = round.state.items[item.id];
                      const options = files.filter((f) => f.category === item.folder);
                      const others = files.filter((f) => f.category !== item.folder);
                      return (
                        <li key={item.id} className="flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
                          <label className="flex items-start gap-2 text-xs flex-1 min-w-0 cursor-pointer">
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              checked={Boolean(st?.done)}
                              disabled={!canEdit || busy === `item:${item.id}`}
                              onChange={(e) => setItem(item.id, e.target.checked)}
                            />
                            <span className="min-w-0">
                              <span className={st?.done ? "text-fg-muted line-through" : "text-fg font-medium"}>{item.label}</span>
                              <span className="block text-fg-muted">
                                {item.owner}
                                {item.note ? ` · ${item.note}` : ""}
                                {st?.doneOn ? ` · done ${st.doneOn}` : ""}
                              </span>
                            </span>
                          </label>
                          <Select
                            aria-label={`File for ${item.label}`}
                            className="md:max-w-xs"
                            value={st?.fileId ?? ""}
                            disabled={!canEdit || busy === `item:${item.id}`}
                            onChange={(e) => setItem(item.id, Boolean(st?.done) || Boolean(e.target.value), e.target.value || null)}
                          >
                            <option value="">No file linked</option>
                            {options.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                            {others.length > 0 && (
                              <optgroup label="Other folders">
                                {others.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </Select>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
