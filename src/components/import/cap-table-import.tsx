"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
} from "lucide-react";
import type { InstrumentKind } from "@/lib/domain/types";
import {
  analyseGrid,
  FIELD_LABEL,
  parseImportFile,
  readGrid,
  summarise,
  type ImportField,
  type ImportPreview,
  type ImportRow,
} from "@/lib/import/normalize";
import { fmtInrCompact, fmtNum, HOLDER_TYPE_LABEL, KIND_LABEL } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Select, cn } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/RiveAsset";

export interface ImportCompany {
  slug: string;
  name: string;
  cin: string;
  authorisedShares: number;
  faceValueInr: number;
  instrumentCount: number;
}

const NEW_COMPANY = "__new__";
/** Wall clock for the "imported in N seconds" note; read only from event handlers. */
const clock = () => Date.now();

const SAMPLE = `Kaveri Seeds Pvt Ltd — shareholding as on 30 Nov 2026
S.No,Name of Shareholder,Category,Class of Security,No. of Securities,Issue Price (₹),Date of Allotment,PAN,Country,% Holding
1,Asha Rao,Promoter,Equity Shares,"40,00,000",10,01/04/2021,ABCPR1234K,India,49.7%
2,Vikram Iyer,Promoter,Equity Shares,"30,00,000",10,01/04/2021,ABCPI5678L,India,37.3%
3,Lotus Growth Fund Pte Ltd,Investor,Series A CCPS,"5,00,000",200,18/11/2026,,Singapore,6.2%
4,Malnad Angels LLP,Investor,Seed CCPS,"2,00,000",50,12/08/2024,AAXFM1234Q,India,2.5%
5,ESOP Pool (unallocated),ESOP,ESOP Pool,"3,50,000",,,,,4.3%
,Total,,,"80,50,000",,,,,100%`;

type Step = "upload" | "review" | "done";

const FIELD_OPTIONS: (ImportField | "")[] = [
  "",
  "holder",
  "holderType",
  "securityClass",
  "series",
  "shares",
  "vestedShares",
  "investedInr",
  "pricePerShare",
  "strikeInr",
  "issueDate",
  "pan",
  "email",
  "address",
  "nationality",
  "residentStatus",
  "folio",
  "notes",
  "conversionRatio",
  "capInr",
  "discountPct",
  "interestPct",
  "ignore",
];

export function CapTableImport({ companies, initialCompany }: { companies: ImportCompany[]; initialCompany?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [companySlug, setCompanySlug] = useState<string>(
    initialCompany && companies.some((c) => c.slug === initialCompany) ? initialCompany : companies.length ? companies[0]!.slug : NEW_COMPANY,
  );
  const [newCompany, setNewCompany] = useState({ name: "", cin: "", authorisedShares: "", faceValueInr: "10", city: "", state: "" });
  const [fileName, setFileName] = useState("");
  const [fileData, setFileData] = useState<ArrayBuffer | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [grid, setGrid] = useState<string[][] | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [overrides, setOverrides] = useState<Record<number, ImportField | null>>({});
  const [rowEdits, setRowEdits] = useState<Record<number, Partial<ImportRow>>>({});
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<{ slug: string; imported: number; holders: number; name: string } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const company = companies.find((c) => c.slug === companySlug) ?? null;

  const load = useCallback(async (name: string, data: ArrayBuffer) => {
    setBusy(true);
    try {
      const p = await parseImportFile(name, data);
      const g = await readGrid(name, data, p.sheetName);
      setSheets(p.sheets);
      setFileData(data);
      setFileName(name);
      setGrid(g);
      setPreview(p);
      setOverrides({});
      setRowEdits({});
      setExcluded(new Set());
      setStartedAt((s) => s ?? clock());
      setStep("review");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't read that file");
    } finally {
      setBusy(false);
    }
  }, []);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("That file is over 15 MB. Export just the cap table sheet and try again.");
      return;
    }
    await load(file.name, await file.arrayBuffer());
  };

  const remap = (index: number, field: ImportField | "") => {
    if (!grid || !preview) return;
    const next = { ...overrides, [index]: field === "" ? null : field };
    setOverrides(next);
    setPreview(analyseGrid(grid, { format: preview.format, sheetName: preview.sheetName }, next));
    setRowEdits({});
    setExcluded(new Set());
  };

  const switchSheet = async (sheetName: string) => {
    if (!fileData) return;
    const g = await readGrid(fileName, fileData, sheetName);
    setGrid(g);
    setOverrides({});
    setRowEdits({});
    setExcluded(new Set());
    setPreview(analyseGrid(g, { format: "xlsx", sheetName }));
  };

  const rows: ImportRow[] = useMemo(
    () => (preview?.rows ?? []).map((r, i) => ({ ...r, ...rowEdits[i] })),
    [preview, rowEdits],
  );
  const included = rows.filter((r, i) => !excluded.has(i) && r.errors.length === 0);
  const totals = useMemo(() => summarise(included), [included]);

  const issuedAfter = useMemo(() => {
    const incoming = included
      .filter((r) => r.kind === "equity" || r.kind === "ccps")
      .reduce((a, r) => a + r.shares * (r.kind === "ccps" ? r.conversionRatio || 1 : 1), 0);
    return incoming;
  }, [included]);
  const authorised = company ? company.authorisedShares : Number(newCompany.authorisedShares) || 0;
  const overAuthorised = authorised > 0 && issuedAfter > authorised && (mode === "replace" || !company || company.instrumentCount === 0);

  const commit = async () => {
    if (!preview) return;
    if (included.length === 0) {
      toast.error("No importable rows. Fix the errors or map the columns first.");
      return;
    }
    setBusy(true);
    try {
      let slug = companySlug;
      let companyName = company?.name ?? newCompany.name;
      if (companySlug === NEW_COMPANY) {
        const suggestedAuth = Math.max(issuedAfter, Math.ceil((issuedAfter * 1.25) / 100_000) * 100_000);
        const res = await fetch("/api/startups", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: newCompany.name,
            cin: newCompany.cin,
            city: newCompany.city,
            state: newCompany.state,
            faceValueInr: Number(newCompany.faceValueInr) || 10,
            authorisedShares: Number(newCompany.authorisedShares) || suggestedAuth || 1_000_000,
          }),
        });
        const json = (await res.json()) as { startup?: { slug: string; name: string }; error?: string };
        if (!res.ok || !json.startup) throw new Error(json.error ?? "Couldn't add the company");
        slug = json.startup.slug;
        companyName = json.startup.name;
      }
      const res = await fetch(`/api/startups/${slug}/import`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileName: fileName || "import.csv",
          format: preview.format,
          mode: companySlug === NEW_COMPANY ? "append" : mode,
          rows: included.map((r) => ({
            holder: r.holder,
            holderType: r.holderType,
            kind: r.kind,
            series: r.series,
            shares: r.shares,
            vestedShares: r.vestedShares,
            investedInr: r.investedInr,
            strikeInr: r.strikeInr,
            conversionRatio: r.conversionRatio,
            capInr: r.capInr,
            discountPct: r.discountPct,
            interestPct: r.interestPct,
            issueDate: r.issueDate,
            email: r.email,
            pan: r.pan,
            address: r.address,
            nationality: r.nationality,
            residentStatus: r.residentStatus,
            category: r.category,
            folio: r.folio,
            notes: r.notes,
          })),
        }),
      });
      const json = (await res.json()) as { imported?: number; holders?: number; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Import failed");
      setResult({ slug, imported: json.imported ?? 0, holders: json.holders ?? 0, name: companyName });
      setElapsed(startedAt ? clock() - startedAt : null);
      setStep("done");
      router.refresh();
      toast.success(`Imported ${json.imported} rows into ${companyName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setStep("upload");
    setPreview(null);
    setGrid(null);
    setFileName("");
    setResult(null);
    setStartedAt(null);
    setElapsed(null);
  };

  const newCompanyValid = companySlug !== NEW_COMPANY || newCompany.name.trim().length >= 2;

  return (
    <div className="page space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <h1 className="page-title text-fg">Import a cap table</h1>
          <p className="text-[13px] text-fg-secondary leading-relaxed">
            Drop in the Excel or CSV your client already has: a founder spreadsheet, a Carta or Qapita export, a register of
            members or an ESOP grant list. We find the header row, read the classes and Indian number formats, and show every
            row before anything is saved. Registers and filing packs build themselves from what you import.
          </p>
        </div>
        <StepIndicator step={step} />
      </div>

      {step === "upload" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card className="p-6 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Import into">
                <Select value={companySlug} onChange={(e) => setCompanySlug(e.target.value)}>
                  {companies.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                  <option value={NEW_COMPANY}>+ New client company</option>
                </Select>
              </Field>
              {company && (
                <div className="text-xs text-fg-muted self-end pb-2 font-num">
                  {company.instrumentCount} cap table rows today · authorised {fmtNum(company.authorisedShares)}
                </div>
              )}
            </div>

            {companySlug === NEW_COMPANY && (
              <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-line bg-surface-subtle p-4">
                <Field label="Company name">
                  <Input value={newCompany.name} onChange={(e) => setNewCompany({ ...newCompany, name: e.target.value })} placeholder="Acme Robotics Pvt Ltd" />
                </Field>
                <Field label="CIN" hint="Optional now, needed on filings">
                  <Input value={newCompany.cin} onChange={(e) => setNewCompany({ ...newCompany, cin: e.target.value.toUpperCase() })} placeholder="U72900KA2022PTC123456" />
                </Field>
                <Field label="Authorised shares" hint="Leave blank to use issued shares + 25%">
                  <Input inputMode="numeric" value={newCompany.authorisedShares} onChange={(e) => setNewCompany({ ...newCompany, authorisedShares: e.target.value.replace(/[^\d]/g, "") })} placeholder="10000000" />
                </Field>
                <Field label="Face value per share (₹)">
                  <Input inputMode="decimal" value={newCompany.faceValueInr} onChange={(e) => setNewCompany({ ...newCompany, faceValueInr: e.target.value })} />
                </Field>
                <Field label="City">
                  <Input value={newCompany.city} onChange={(e) => setNewCompany({ ...newCompany, city: e.target.value })} placeholder="Bengaluru" />
                </Field>
                <Field label="State">
                  <Input value={newCompany.state} onChange={(e) => setNewCompany({ ...newCompany, state: e.target.value })} placeholder="Karnataka" />
                </Field>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void onFile(e.dataTransfer.files[0]);
              }}
              className={cn(
                "rounded-2xl border border-dashed px-6 py-12 text-center transition-colors duration-150",
                dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-surface-subtle",
              )}
            >
              <FileSpreadsheet className="mx-auto h-8 w-8 text-fg-muted" />
              <p className="mt-3 text-sm font-medium text-fg">Drop an .xlsx, .csv or .json file here</p>
              <p className="mt-1 text-xs text-fg-muted">It&apos;s read in your browser first. Nothing is saved until you confirm.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={() => inputRef.current?.click()} disabled={busy || !newCompanyValid}>
                  <Upload className="h-3.5 w-3.5" />
                  Choose file
                </Button>
                <Button variant="secondary" disabled={busy || !newCompanyValid} onClick={() => void load("sample-register.csv", new TextEncoder().encode(SAMPLE).buffer as ArrayBuffer)}>
                  Try a sample file
                </Button>
              </div>
              {!newCompanyValid && <p className="mt-3 text-xs text-fg-muted">Name the new company first.</p>}
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                accept=".xlsx,.xlsm,.csv,.tsv,.txt,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </Card>

          <Card className="p-6 space-y-4 text-[13px] text-fg-secondary">
            <h2 className="text-sm font-semibold text-fg">What we can read</h2>
            <ul className="space-y-2.5 list-disc pl-4 marker:text-fg-faint">
              <li>One row per holding with a class column, or one column per class (Equity, Seed CCPS, ESOP…).</li>
              <li>Title rows above the header, total rows and % columns are skipped.</li>
              <li>Indian formats: 12,00,000 · ₹1.5 Cr · 40 L · dates like 05/04/2024 (5 April).</li>
              <li>Equity, CCPS, CCDs, iSAFE notes, ESOP pool and grants, phantom units, revenue share.</li>
              <li>PAN, address, country and residency feed the registers and FEMA packs.</li>
            </ul>
            <a href="/templates/cap-table-import-template.csv" download className="btn btn-secondary btn-sm inline-flex">
              <Download className="h-3.5 w-3.5" />
              Download template
            </a>
          </Card>
        </div>
      )}

      {step === "review" && preview && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[13px] text-fg-secondary">
              <span className="font-medium text-fg">{fileName}</span>
              {preview.sheetName && sheets.length <= 1 && <> · sheet “{preview.sheetName}”</>} · header on line {preview.headerRow} · importing into{" "}
              <span className="font-medium text-fg">{company?.name ?? (newCompany.name || "new company")}</span>
            </div>
            <div className="flex items-center gap-2">
              {sheets.length > 1 && (
                <Select aria-label="Sheet" value={preview.sheetName ?? ""} onChange={(e) => void switchSheet(e.target.value)} className="h-8 text-xs">
                  {sheets.map((s) => (
                    <option key={s} value={s}>
                      Sheet: {s}
                    </option>
                  ))}
                </Select>
              )}
              <Button variant="ghost" size="sm" onClick={reset}>
                <RotateCcw className="h-3.5 w-3.5" />
                Choose another file
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Rows ready" value={fmtNum(included.length)} hint={`${totals.holders} stakeholders`} />
            <Stat
              label="Equity + CCPS being added"
              value={fmtNum(issuedAfter)}
              hint={authorised ? `of ${fmtNum(authorised)} authorised` : "authorised set on import"}
              tone={overAuthorised ? "warn" : undefined}
            />
            <Stat label="Need a look" value={fmtNum(rows.filter((r, i) => !excluded.has(i) && r.errors.length === 0 && r.warnings.length > 0).length)} hint="rows with warnings" />
            <Stat label="Can't import" value={fmtNum(rows.filter((r) => r.errors.length > 0).length)} hint="rows with errors" tone={rows.some((r) => r.errors.length) ? "error" : undefined} />
          </div>

          {(preview.notices.length > 0 || overAuthorised) && (
            <div className="space-y-2">
              {preview.notices.map((n) => (
                <p key={n} className="flex items-start gap-2 text-[13px] text-fg-secondary">
                  <CircleAlert className="h-4 w-4 mt-0.5 shrink-0 text-fg-muted" />
                  {n}
                </p>
              ))}
              {overAuthorised && (
                <p className="flex items-start gap-2 text-[13px] text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  Issued shares would exceed authorised capital. The filing queue will raise an SH-7 pack for the increase.
                </p>
              )}
            </div>
          )}

          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b border-line flex items-center justify-between">
              <h3 className="text-sm font-semibold">Columns</h3>
              <span className="text-xs text-fg-muted">Change any mapping and the rows update</span>
            </div>
            <div className="grid gap-x-6 gap-y-3 p-6 sm:grid-cols-2 lg:grid-cols-3">
              {preview.columns
                .filter((c) => c.header.trim())
                .map((c) => (
                  <div key={c.index} className="flex items-center gap-3 min-w-0">
                    <span className="w-2/5 truncate text-[13px] text-fg" title={c.header}>
                      {c.header}
                    </span>
                    <div className="flex-1 min-w-0">
                      {c.classColumn ? (
                        <div className="h-9 flex items-center">
                          <Badge tone="violet">{KIND_LABEL[c.classColumn.kind]} column</Badge>
                        </div>
                      ) : (
                        <Select
                          aria-label={`Map column ${c.header}`}
                          value={c.field ?? ""}
                          onChange={(e) => remap(c.index, e.target.value as ImportField | "")}
                          className={cn(!c.field && "text-fg-muted")}
                        >
                          {FIELD_OPTIONS.map((f) => (
                            <option key={f || "none"} value={f}>
                              {f ? FIELD_LABEL[f] : "Not mapped"}
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Rows</h3>
              <div className="flex flex-wrap gap-1.5">
                {(Object.entries(totals.byKind) as [InstrumentKind, { count: number; shares: number; investedInr: number }][]).map(([k, v]) => (
                  <Badge key={k} tone="neutral">
                    {KIND_LABEL[k]} · {v.count}
                  </Badge>
                ))}
              </div>
            </div>
            {rows.length === 0 ? (
              <EmptyState kind="search" title="No rows yet" compact>
                Map the stakeholder name column above and the rows will appear here.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-surface-subtle text-xs text-fg-muted">
                    <tr>
                      <th className="pl-6 pr-2 py-3 font-medium w-8">
                        <span className="sr-only">Include</span>
                      </th>
                      <th className="px-3 py-3 font-medium">Line</th>
                      <th className="px-3 py-3 font-medium">Stakeholder</th>
                      <th className="px-3 py-3 font-medium">Role</th>
                      <th className="px-3 py-3 font-medium">Security</th>
                      <th className="px-3 py-3 font-medium text-right">Shares / units</th>
                      <th className="px-3 py-3 font-medium text-right">Amount</th>
                      <th className="px-3 py-3 font-medium">Date</th>
                      <th className="px-3 pr-6 py-3 font-medium">Checks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r, i) => {
                      const off = excluded.has(i) || r.errors.length > 0;
                      return (
                        <tr key={`${r.line}-${i}`} className={cn(off && "opacity-55")}>
                          <td className="pl-6 pr-2 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Include ${r.holder}`}
                              disabled={r.errors.length > 0}
                              checked={!off}
                              onChange={() =>
                                setExcluded((s) => {
                                  const n = new Set(s);
                                  if (n.has(i)) n.delete(i);
                                  else n.add(i);
                                  return n;
                                })
                              }
                              className="h-4 w-4 accent-[var(--brand)] cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-num text-fg-muted">{r.line}</td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-fg">{r.holder}</div>
                            <div className="text-xs text-fg-muted">
                              {[r.pan, r.residentStatus === "non_resident" ? "Non-resident" : r.residentStatus === "resident" ? "Resident" : null]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 min-w-[128px]">
                            <Select
                              aria-label={`Role for ${r.holder}`}
                              value={r.holderType}
                              onChange={(e) => setRowEdits((s) => ({ ...s, [i]: { ...s[i], holderType: e.target.value as ImportRow["holderType"] } }))}
                              className="h-8 text-xs"
                            >
                              {Object.entries(HOLDER_TYPE_LABEL).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                  {r.holderTypeInferred && k === preview.rows[i]?.holderType ? " (guessed)" : ""}
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="px-3 py-2.5 min-w-[170px]">
                            <Select
                              aria-label={`Security for ${r.holder}`}
                              value={r.kind}
                              onChange={(e) => setRowEdits((s) => ({ ...s, [i]: { ...s[i], kind: e.target.value as InstrumentKind } }))}
                              className="h-8 text-xs"
                            >
                              {Object.entries(KIND_LABEL).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                </option>
                              ))}
                            </Select>
                            <div className="text-xs text-fg-muted mt-1 truncate max-w-[200px]">{r.series}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-num">{r.shares ? fmtNum(r.shares) : "—"}</td>
                          <td className="px-3 py-2.5 text-right font-num">{r.investedInr ? fmtInrCompact(r.investedInr) : "—"}</td>
                          <td className="px-3 py-2.5 font-num text-fg-secondary whitespace-nowrap">{r.issueDate ?? "—"}</td>
                          <td className="px-3 pr-6 py-2.5 min-w-[200px]">
                            {r.errors.length > 0 ? (
                              <span className="text-xs text-rose-700 dark:text-rose-300">{r.errors.join("; ")}</span>
                            ) : r.warnings.length > 0 ? (
                              <span className="text-xs text-amber-800 dark:text-amber-300">{r.warnings.join("; ")}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs text-accent">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {preview.skipped.length > 0 && (
              <p className="px-6 py-3 border-t border-line text-xs text-fg-muted">
                Skipped {preview.skipped.length} line{preview.skipped.length === 1 ? "" : "s"}:{" "}
                {preview.skipped.slice(0, 6).map((s) => `line ${s.line} (${s.reason.toLowerCase()})`).join(", ")}
                {preview.skipped.length > 6 ? "…" : ""}
              </p>
            )}
          </Card>

          <Card className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {company && company.instrumentCount > 0 ? (
              <div className="flex flex-col sm:flex-row gap-3 text-[13px]">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="radio" name="mode" checked={mode === "append"} onChange={() => setMode("append")} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium text-fg">Add to the existing cap table</span>
                    <span className="block text-xs text-fg-muted">Keeps the {company.instrumentCount} rows already there</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="radio" name="mode" checked={mode === "replace"} onChange={() => setMode("replace")} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium text-fg">Replace it</span>
                    <span className="block text-xs text-fg-muted">Clears current rows and their history first</span>
                  </span>
                </label>
              </div>
            ) : (
              <p className="text-[13px] text-fg-secondary">
                {included.length} rows will be added. Each becomes an allotment or grant in the registers.
              </p>
            )}
            <Button onClick={commit} disabled={busy || included.length === 0}>
              {busy ? "Importing…" : `Import ${included.length} row${included.length === 1 ? "" : "s"}`}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Card>
        </div>
      )}

      {step === "done" && result && (
        <Card className="p-8 space-y-6">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="h-6 w-6 text-accent shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-fg">
                {result.name} is in: {fmtNum(result.imported)} rows, {fmtNum(result.holders)} stakeholders
              </h2>
              <p className="text-[13px] text-fg-secondary">
                {elapsed !== null && elapsed < 3_600_000 ? `Done in ${formatElapsed(elapsed)}. ` : ""}
                The register of members, ESOP register and filing queue have already picked up these allotments.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/startups/${result.slug}?tab=captable`} className="btn btn-primary btn-sm">
              Open cap table
            </Link>
            <Link href={`/startups/${result.slug}?tab=registers`} className="btn btn-secondary btn-sm">
              View registers
            </Link>
            <Link href={`/startups/${result.slug}?tab=filings`} className="btn btn-secondary btn-sm">
              View filing packs
            </Link>
            <Button variant="ghost" size="sm" onClick={reset}>
              Import another file
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function formatElapsed(ms: number) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} seconds`;
  const m = Math.floor(s / 60);
  return `${m} min ${s % 60} s`;
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" | "error" }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <p
        className={cn(
          "mt-1.5 font-num text-xl font-semibold",
          tone === "warn" ? "text-amber-700 dark:text-amber-300" : tone === "error" ? "text-rose-700 dark:text-rose-300" : "text-fg",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
    </Card>
  );
}

function StepIndicator({ step }: { step: Step }) {
  const steps: [Step, string][] = [
    ["upload", "Choose file"],
    ["review", "Check rows"],
    ["done", "Imported"],
  ];
  const at = steps.findIndex(([s]) => s === step);
  return (
    <ol className="flex items-center gap-2 text-xs shrink-0" aria-label="Import progress">
      {steps.map(([s, label], i) => (
        <li key={s} className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex h-5 w-5 items-center justify-center rounded-full font-num text-[11px]",
              i < at ? "bg-accent text-on-accent" : i === at ? "bg-fg text-canvas" : "bg-fg/[0.07] text-fg-muted",
            )}
            aria-current={i === at ? "step" : undefined}
          >
            {i + 1}
          </span>
          <span className={cn(i === at ? "text-fg font-medium" : "text-fg-muted")}>{label}</span>
          {i < steps.length - 1 && <span className="w-5 h-px bg-line-strong" />}
        </li>
      ))}
    </ol>
  );
}

