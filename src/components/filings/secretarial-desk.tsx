"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardCopy, Download, Info, Landmark, Pencil, Plus, Send, Trash2, XCircle } from "lucide-react";
import type { InstrumentRow } from "@/lib/queries";
import type { FilingPack } from "@/lib/filings/packs";
import { buildRegisters, type LedgerEvent, type StakeholderProfile } from "@/lib/registers/registers";
import { buildDesk, totalLateFees, type CheckLevel, type DeskTask, type Valuation } from "@/lib/filings/secretarial";
import { aoc4Checklist, fieldSheets, fyLabel, g2RegisterCsv, type FieldSheet } from "@/lib/filings/annual";
import { lateFee } from "@/lib/filings/late-fees";
import { KIND_SPECS, PROFILE_FIELDS, type FieldSpec, type G2Kind, type G2Record } from "@/lib/registers/g2-schema";
import { Badge, Button, Card, Field, Input, Modal, Select, cn } from "@/components/ui/primitives";
import { logGeneratedDocument } from "@/lib/audit/client";

export interface DisclosureRow {
  id: string;
  directorId: string;
  kind: "mbp1" | "dir8" | "both";
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
  response: Record<string, unknown> | null;
}

interface Company {
  slug: string;
  name: string;
  cin: string;
  faceValueInr: number;
  authorisedShares: number;
}

type View = "todo" | "checks" | "records" | "annual" | "profile";
const VIEWS: { id: View; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "checks", label: "Checks" },
  { id: "records", label: "Registers" },
  { id: "annual", label: "Annual filings" },
  { id: "profile", label: "Company profile" },
];

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const todayIndia = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
/** Red is kept for costly items only (UI direction): ₹10,000+ of fees, or a fee we can't compute. */
const COSTLY = 10_000;

/** Records the register export on the audit trail, then saves it. */
async function download(startupSlug: string, name: string, text: string) {
  try {
    await logGeneratedDocument({ kind: "secretarial_register", title: name, format: "csv", startupSlug, content: text });
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Download stopped.");
    return;
  }
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function SecretarialDesk(props: {
  company: Company;
  instruments: InstrumentRow[];
  events: LedgerEvent[];
  stakeholders: StakeholderProfile[];
  packs: FilingPack[];
  valuations: Valuation[];
  initialRecords: G2Record[];
  extensions: { key: string; dueDate: string; scope: "platform" | "firm" }[];
  disclosures: DisclosureRow[];
  canWrite: boolean;
  canWriteCapTable: boolean;
}) {
  const { company } = props;
  const [records, setRecords] = useState<G2Record[]>(props.initialRecords);
  const [view, setView] = useState<View>("todo");
  const today = todayIndia();

  const registers = useMemo(
    () =>
      buildRegisters({
        company: { name: company.name, cin: company.cin, faceValueInr: company.faceValueInr },
        events: props.events,
        instruments: props.instruments,
        stakeholders: props.stakeholders,
      }),
    [company, props.events, props.instruments, props.stakeholders],
  );
  const extensions = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of props.extensions.filter((e) => e.scope === "platform")) m.set(e.key, e.dueDate);
    for (const e of props.extensions.filter((e) => e.scope === "firm")) m.set(e.key, e.dueDate);
    return m;
  }, [props.extensions]);
  const desk = useMemo(
    () => buildDesk({ today, company, records, registers, valuations: props.valuations, packs: props.packs, extensions }),
    [today, company, records, registers, props.valuations, props.packs, extensions],
  );
  const fees = totalLateFees(desk.tasks);
  const open = desk.tasks.filter((t) => t.status !== "done");
  const overdue = desk.tasks.filter((t) => t.status === "overdue").length;
  const issues = desk.checks.filter((c) => c.level === "error" || c.level === "warning").length;

  async function save(kind: G2Kind, data: Record<string, unknown>, id?: string) {
    const res = await fetch(`/api/startups/${company.slug}/secretarial`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, data, id }),
    });
    const json = (await res.json().catch(() => ({}))) as { record?: G2Record; error?: string };
    if (!res.ok || !json.record) {
      toast.error(json.error ?? "Couldn't save");
      return false;
    }
    const rec = json.record;
    setRecords((rs) => (rs.some((r) => r.id === rec.id) ? rs.map((r) => (r.id === rec.id ? rec : r)) : [...rs, rec]));
    toast.success("Saved");
    return true;
  }

  async function remove(id: string) {
    const res = await fetch(`/api/startups/${company.slug}/secretarial?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Couldn't remove it");
    setRecords((rs) => rs.filter((r) => r.id !== id));
    toast.success("Removed (kept in the audit trail)");
  }

  return (
    <div className="page space-y-8">
      <div className="space-y-3">
        <Link href={`/startups/${company.slug}?tab=filings`} className="inline-flex items-center gap-1.5 text-xs text-fg-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" /> {company.name}
        </Link>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl space-y-1.5 min-w-0">
            <h1 className="page-title text-fg">Secretarial desk</h1>
            <p className="text-sm text-fg-muted">
              Directors, DIN and DIR-3 KYC, DSC expiry, event filings, annual returns and FEMA checks, worked out from {company.name}&apos;s registers.
              Late fees are estimates with the rule they come from; a CS reviews before filing.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 w-full lg:w-[480px] shrink-0">
            <Stat label="Health score" value={`${desk.score.score}`} sub={`Grade ${desk.score.grade}`} tone={desk.score.score >= 85 ? "pos" : desk.score.score >= 60 ? "due" : "late"} />
            <Stat label="Overdue" value={String(overdue)} sub={`${open.length} open`} tone={overdue ? "due" : "pos"} />
            <Stat
              label="Late fees so far"
              value={fees.amountInr ? rupees(fees.amountInr) : "₹0"}
              sub={fees.unknown ? `+${fees.unknown} to check` : "estimate"}
              tone={fees.amountInr >= COSTLY || fees.unknown ? "late" : fees.amountInr ? "due" : "pos"}
            />
          </div>
        </div>
        {desk.score.parts.length > 0 && (
          <p className="text-xs text-fg-muted">
            <span className="font-num">Score {desk.score.score} of 100</span>
            {desk.score.parts.map((p) => (
              <span key={p.label}>
                {" · "}
                {p.label} <span className="font-num">(−{Math.abs(p.points)})</span>
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Sections">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={cn(
              "shrink-0 px-3.5 py-2.5 text-sm font-medium border-b-2 -mb-px cursor-pointer",
              view === v.id ? "border-fg text-fg" : "border-transparent text-fg-muted hover:text-fg",
            )}
          >
            {v.label}
            {v.id === "checks" && issues > 0 && <span className="ml-1.5 text-xs text-due">{issues}</span>}
          </button>
        ))}
      </div>

      {view === "todo" && <TodoView tasks={desk.tasks} authorisedCapital={company.authorisedShares * company.faceValueInr} />}
      {view === "checks" && <ChecksView checks={desk.checks} />}
      {view === "records" && (
        <RecordsView
          records={records}
          canWrite={props.canWrite}
          onSave={save}
          onRemove={remove}
          companyName={company.name}
          slug={company.slug}
          instruments={props.canWriteCapTable ? props.instruments : []}
          disclosures={props.disclosures}
        />
      )}
      {view === "annual" && <AnnualView company={company} registers={registers} records={records} />}
      {view === "profile" && (
        <ProfileView
          profile={(records.find((r) => r.kind === "profile")?.data as Record<string, unknown>) ?? {}}
          canWrite={props.canWrite}
          onSave={(d) => save("profile", d)}
        />
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "pos" | "due" | "late" }) {
  return (
    <Card className="px-4 py-3 min-w-0">
      <div className="text-[12px] text-fg-muted leading-tight">{label}</div>
      <div className={cn("text-xl font-semibold tabular-nums truncate", tone === "pos" ? "text-pos" : tone === "due" ? "text-due" : "text-late")}>{value}</div>
      <div className="text-[11px] text-fg-muted truncate">{sub}</div>
    </Card>
  );
}

const STATUS_LABEL: Record<DeskTask["status"], string> = { overdue: "Overdue", due_soon: "Due soon", upcoming: "Upcoming", done: "Done" };

function TodoView({ tasks, authorisedCapital }: { tasks: DeskTask[]; authorisedCapital: number }) {
  const [showDone, setShowDone] = useState(false);
  const list = showDone ? tasks : tasks.filter((t) => t.status !== "done");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-fg">Filings and deadlines</h2>
          <label className="flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done
          </label>
        </div>
        {list.length === 0 && <Card className="p-6 text-sm text-fg-muted">Nothing open. Add directors, charges and other records on the Registers tab to track their filings.</Card>}
        {list.map((t) => {
          const costly = t.fee && (t.fee.amountInr == null || t.fee.amountInr >= COSTLY);
          return (
            <Card key={t.key} className="p-4 space-y-2 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{t.form}</Badge>
                    <Badge tone={t.status === "done" ? "emerald" : t.status === "overdue" ? (costly ? "rose" : "amber") : t.status === "due_soon" ? "amber" : "neutral"}>
                      {STATUS_LABEL[t.status]}
                    </Badge>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-fg break-words">{t.title}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm tabular-nums text-fg">{fmt(t.dueDate)}</div>
                  {t.fee && (
                    <div className={cn("text-xs tabular-nums", costly ? "text-late" : "text-due")}>
                      {t.fee.amountInr == null ? "Fee: check portal" : `${rupees(t.fee.amountInr)} late fee`} · {t.fee.daysLate}d
                    </div>
                  )}
                </div>
              </div>
              <p className="text-xs text-fg-muted break-words">{t.rule}</p>
              {t.fee && (
                <p className="text-xs text-fg-muted break-words">
                  <span className="font-medium text-fg-secondary">{t.fee.certainty === "rule" ? "Per rule" : t.fee.certainty === "estimate" ? "Estimate" : "Check"}:</span> {t.fee.basis}
                  {t.fee.note ? `. ${t.fee.note}` : ""}
                </p>
              )}
              {t.caution && <p className="text-xs text-due break-words">{t.caution}</p>}
            </Card>
          );
        })}
      </div>
      <FeeCalculator authorisedCapital={authorisedCapital} />
    </div>
  );
}

const CALC_FORMS = ["AOC-4", "MGT-7", "MGT-7A", "ADT-1", "DIR-12", "PAS-3", "MGT-14", "SH-7", "DPT-3", "SH-11", "DIR-3 KYC", "CHG-1", "MSME-1", "FC-GPR", "FC-TRS", "DI", "FLA", "LLP-11", "LLP-8"];

function FeeCalculator({ authorisedCapital }: { authorisedCapital: number }) {
  const [form, setForm] = useState("AOC-4");
  const [due, setDue] = useState("");
  const [on, setOn] = useState(todayIndia());
  const [capital, setCapital] = useState(String(authorisedCapital || ""));
  const [amount, setAmount] = useState("");
  const [repeat, setRepeat] = useState(false);
  const fema = ["FC-GPR", "FC-TRS", "DI", "FLA"].includes(form);
  const fee = due && on ? lateFee({ form, dueDate: due, on, nominalCapitalInr: Number(capital) || 0, repeatDefault: repeat, amountInr: Number(amount) || 0 }) : null;
  return (
    <Card className="p-4 space-y-3 h-fit">
      <div>
        <h3 className="text-sm font-semibold text-fg">Late-fee calculator</h3>
        <p className="text-xs text-fg-muted">MCA additional fees, DIR-3 KYC and RBI late submission fees.</p>
      </div>
      <Field label="Form">
        <Select value={form} onChange={(e) => setForm(e.target.value)}>
          {CALC_FORMS.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Due date">
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Filed on">
          <Input type="date" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
      </div>
      {fema ? (
        <Field label="Amount involved (₹)">
          <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
      ) : (
        <Field label="Authorised capital (₹)" hint="Sets the normal fee slab">
          <Input inputMode="numeric" value={capital} onChange={(e) => setCapital(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
      )}
      {!fema && (
        <label className="flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Third delay (higher additional fee)
        </label>
      )}
      {fee && (
        <div className="rounded-xl bg-surface-subtle p-3 space-y-1">
          <div className="text-lg font-semibold tabular-nums text-fg">{fee.amountInr == null ? "Check on portal" : rupees(fee.amountInr)}</div>
          <div className="text-xs text-fg-muted">{fee.daysLate} days late · {fee.basis}</div>
          {fee.note && <div className="text-xs text-fg-muted">{fee.note}</div>}
        </div>
      )}
    </Card>
  );
}

const LEVEL: Record<CheckLevel, { icon: typeof Info; cls: string; label: string }> = {
  error: { icon: XCircle, cls: "text-late", label: "Fix" },
  warning: { icon: AlertTriangle, cls: "text-due", label: "Check" },
  info: { icon: Info, cls: "text-fg-muted", label: "Note" },
  ok: { icon: CheckCircle2, cls: "text-pos", label: "OK" },
};
const AREA: Record<string, string> = {
  directors: "Directors",
  ownership: "Beneficial owners",
  fema: "FEMA and FDI",
  demat: "Demat",
  csr: "CSR",
  startup: "Startup India",
  registers: "Registers",
  rpt: "Related parties",
  deposits: "Deposits",
};

function ChecksView({ checks }: { checks: ReturnType<typeof buildDesk>["checks"] }) {
  const rank = { error: 0, warning: 1, info: 2, ok: 3 } as const;
  const sorted = [...checks].sort((a, b) => rank[a.level] - rank[b.level]);
  if (sorted.length === 0) return <Card className="p-6 text-sm text-fg-muted">No checks yet. Fill the company profile and registers to run them.</Card>;
  return (
    <div className="space-y-2">
      {sorted.map((c) => {
        const L = LEVEL[c.level];
        return (
          <Card key={c.key} className="p-4 flex gap-3 min-w-0">
            <L.icon className={cn("h-4 w-4 mt-0.5 shrink-0", L.cls)} aria-label={L.label} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-fg break-words">{c.title}</span>
                <Badge tone="neutral">{AREA[c.area] ?? c.area}</Badge>
              </div>
              <p className="text-xs text-fg-secondary break-words">{c.detail}</p>
              <p className="text-[11px] text-fg-muted break-words">{c.rule}</p>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

type RecordKind = Exclude<G2Kind, "profile">;

function RecordsView({
  records,
  canWrite,
  onSave,
  onRemove,
  companyName,
  slug,
  instruments,
  disclosures,
}: {
  records: G2Record[];
  canWrite: boolean;
  onSave: (kind: G2Kind, data: Record<string, unknown>, id?: string) => Promise<boolean>;
  onRemove: (id: string) => Promise<unknown>;
  companyName: string;
  slug: string;
  instruments: InstrumentRow[];
  disclosures: DisclosureRow[];
}) {
  const [kind, setKind] = useState<RecordKind>("director");
  const [editing, setEditing] = useState<{ id?: string; data: Record<string, unknown> } | null>(null);
  const [link, setLink] = useState<{ name: string; url: string; expiresAt: string } | null>(null);
  const [buyback, setBuyback] = useState<G2Record | null>(null);

  async function askDisclosure(r: G2Record) {
    const res = await fetch(`/api/startups/${slug}/secretarial`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "disclosure-link", directorId: r.id, kind: "both" }),
    });
    const j = (await res.json().catch(() => ({}))) as { path?: string; expiresAt?: string; error?: string };
    if (!res.ok || !j.path) return void toast.error(j.error ?? "Couldn't create the link");
    setLink({ name: String((r.data as Record<string, unknown>).name ?? "the director"), url: `${window.location.origin}${j.path}`, expiresAt: j.expiresAt ?? "" });
  }
  const spec = KIND_SPECS[kind];
  const rows = records.filter((r) => r.kind === kind);
  const cols = spec.fields.slice(0, 5);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(KIND_SPECS) as RecordKind[]).map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={cn("chip cursor-pointer", k === kind ? "bg-fg text-surface border-fg" : "bg-surface-subtle text-fg-secondary border-line hover:text-fg")}
          >
            {KIND_SPECS[k].title}
            <span className="opacity-70">{records.filter((r) => r.kind === k).length || ""}</span>
          </button>
        ))}
      </div>
      <Card className="p-4 sm:p-5 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-fg">{spec.register}</h2>
            <p className="text-xs text-fg-muted">{spec.summary}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              disabled={rows.length === 0}
              onClick={() =>
                void download(
                  slug,
                  `${kind}-register.csv`,
                  g2RegisterCsv(kind, records, spec.fields.map((f) => ({ key: f.key, label: f.label })), `${spec.register}: ${companyName}`),
                )
              }
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => setEditing({ data: {} })}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            )}
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-fg-muted">Nothing recorded yet.</p>
        ) : (
          <div className="overflow-x-auto -mx-4 sm:mx-0">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-xs text-fg-muted border-b border-line">
                  {cols.map((c) => (
                    <th key={c.key} className="py-2 px-2 font-medium">
                      {c.label}
                    </th>
                  ))}
                  <th className="py-2 px-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0">
                    {cols.map((c) => (
                      <td key={c.key} className="py-2 px-2 text-fg-secondary break-words">
                        {display(c, (r.data as Record<string, unknown>)[c.key])}
                      </td>
                    ))}
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {canWrite && kind === "director" && !(r.data as Record<string, unknown>).ceasedOn && (
                        <button aria-label="Ask for MBP-1 and DIR-8 by link" title="Ask for MBP-1 and DIR-8 by link" className="p-1.5 text-fg-muted hover:text-fg cursor-pointer" onClick={() => askDisclosure(r)}>
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canWrite && kind === "buyback" && instruments.length > 0 && !((r.data as Record<string, unknown>).lines as unknown[] | undefined)?.length && (
                        <button aria-label="Record on the cap table" title="Record on the cap table" className="p-1.5 text-fg-muted hover:text-fg cursor-pointer" onClick={() => setBuyback(r)}>
                          <Landmark className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canWrite && (
                        <>
                          <button aria-label="Edit" className="p-1.5 text-fg-muted hover:text-fg cursor-pointer" onClick={() => setEditing({ id: r.id, data: r.data as Record<string, unknown> })}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button aria-label="Remove" className="p-1.5 text-fg-muted hover:text-fg cursor-pointer" onClick={() => onRemove(r.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {kind === "director" && disclosures.length > 0 && <DisclosureList disclosures={disclosures} records={records} />}
      {link && (
        <Modal open onOpenChange={(o) => !o && setLink(null)} title={`Link for ${link.name}`} description="MBP-1 and DIR-8. One use, valid for 14 days. Send it by email or WhatsApp.">
          <div className="space-y-3">
            <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  void navigator.clipboard.writeText(link.url);
                  toast.success("Link copied");
                }}
              >
                <ClipboardCopy className="h-3.5 w-3.5" /> Copy link
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {buyback && <BuybackModal slug={slug} record={buyback} instruments={instruments} onClose={() => setBuyback(null)} />}
      {editing && (
        <Modal open onOpenChange={(o) => !o && setEditing(null)} title={`${editing.id ? "Edit" : "Add"}: ${spec.title}`} description={spec.register}>
          <RecordForm
            fields={spec.fields}
            initial={editing.data}
            onSubmit={async (d) => {
              if (await onSave(kind, d, editing.id)) setEditing(null);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function display(f: FieldSpec, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (f.type === "bool") return v ? "Yes" : "No";
  if (f.type === "money") return rupees(Number(v));
  if (f.type === "date") return fmt(String(v));
  if (f.type === "select") return f.options?.[String(v)] ?? String(v);
  return String(v);
}

function RecordForm({ fields, initial, onSubmit, submitLabel = "Save" }: { fields: FieldSpec[]; initial: Record<string, unknown>; onSubmit: (d: Record<string, unknown>) => Promise<void>; submitLabel?: string }) {
  const [vals, setVals] = useState<Record<string, unknown>>(() => {
    const v: Record<string, unknown> = {};
    for (const f of fields) v[f.key] = initial[f.key] ?? (f.type === "bool" ? false : f.type === "select" ? Object.keys(f.options ?? {})[0] : "");
    return v;
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: unknown) => setVals((s) => ({ ...s, [k]: v }));
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit(vals);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) =>
          f.type === "bool" ? (
            <label key={f.key} className="flex items-start gap-2 text-sm text-fg-secondary sm:col-span-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={Boolean(vals[f.key])} onChange={(e) => set(f.key, e.target.checked)} />
              <span>
                {f.label}
                {f.hint && <span className="block text-xs text-fg-muted">{f.hint}</span>}
              </span>
            </label>
          ) : (
            <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`} hint={f.hint}>
              {f.type === "select" ? (
                <Select value={String(vals[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)}>
                  {Object.entries(f.options ?? {}).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  type={f.type === "date" ? "date" : f.type === "email" ? "email" : "text"}
                  inputMode={f.type === "money" || f.type === "number" ? "decimal" : undefined}
                  required={f.required}
                  value={vals[f.key] === null || vals[f.key] === undefined ? "" : String(vals[f.key])}
                  onChange={(e) => set(f.key, f.type === "money" || f.type === "number" ? e.target.value.replace(/[^\d.]/g, "") : e.target.value)}
                />
              )}
            </Field>
          ),
        )}
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function ProfileView({ profile, canWrite, onSave }: { profile: Record<string, unknown>; canWrite: boolean; onSave: (d: Record<string, unknown>) => Promise<boolean> }) {
  return (
    <Card className="p-4 sm:p-6 space-y-4 max-w-3xl">
      <div>
        <h2 className="text-base font-semibold text-fg">Company profile</h2>
        <p className="text-xs text-fg-muted">Drives the small company test, demat (Rule 9B), CSR, FDI caps, Form DI, DPIIT and LLP/OPC calendars.</p>
      </div>
      {canWrite ? (
        <RecordForm fields={PROFILE_FIELDS} initial={profile} onSubmit={async (d) => void (await onSave(d))} submitLabel="Save profile" />
      ) : (
        <dl className="grid gap-2 sm:grid-cols-2 text-sm">
          {PROFILE_FIELDS.map((f) => (
            <div key={f.key}>
              <dt className="text-xs text-fg-muted">{f.label}</dt>
              <dd className="text-fg">{display(f, profile[f.key])}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

function AnnualView({ company, registers, records }: { company: Company; registers: ReturnType<typeof buildRegisters>; records: G2Record[] }) {
  const now = todayIndia();
  const currentFy = Number(now.slice(5, 7)) >= 4 ? Number(now.slice(0, 4)) : Number(now.slice(0, 4)) - 1;
  const [fy, setFy] = useState(currentFy - 1);
  const input = { company, registers, records, fyStart: fy };
  const sheets = fieldSheets(input);
  const aoc = aoc4Checklist(input);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="text-sm text-fg-muted">Financial year</span>
        <Select value={String(fy)} onChange={(e) => setFy(Number(e.target.value))} className="w-auto">
          {[currentFy, currentFy - 1, currentFy - 2].map((y) => (
            <option key={y} value={y}>
              {fyLabel(y)}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-semibold text-fg">AOC-4 checklist</h2>
          <ul className="space-y-2">
            {aoc.items.map((i) => (
              <li key={i.text} className="flex gap-2 text-sm">
                {i.done === true ? <CheckCircle2 className="h-4 w-4 text-pos shrink-0 mt-0.5" /> : i.done === false ? <AlertTriangle className="h-4 w-4 text-due shrink-0 mt-0.5" /> : <span className="h-4 w-4 rounded-full border border-line shrink-0 mt-0.5" />}
                <span className="min-w-0">
                  <span className="text-fg-secondary">{i.text}</span> <span className="text-[11px] text-fg-muted">{i.rule}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-fg">Board&apos;s report outline</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(aoc.boardReport.map((l, i) => `${i + 1}. ${l}`).join("\n"));
                toast.success("Outline copied");
              }}
            >
              <ClipboardCopy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-fg-secondary">
            {aoc.boardReport.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ol>
        </Card>
      </div>
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-fg">MCA V3 field sheets</h2>
        <p className="text-xs text-fg-muted">Copy each value into the web form. Missing values show what to fill first.</p>
        {sheets.map((s) => (
          <Sheet key={s.key} sheet={s} />
        ))}
      </div>
    </div>
  );
}

function Sheet({ sheet }: { sheet: FieldSheet }) {
  const missing = sheet.fields.filter((f) => f.missing).length;
  return (
    <details className="surface-card rounded-2xl p-4 group" open={sheet.form.startsWith("MGT-7")}>
      <summary className="cursor-pointer list-none flex flex-wrap items-center gap-2">
        <Badge tone="neutral">{sheet.form}</Badge>
        <span className="text-sm font-medium text-fg">{sheet.title}</span>
        {missing > 0 && <Badge tone="amber">{missing} to fill</Badge>}
      </summary>
      <p className="mt-2 text-xs text-fg-muted">{sheet.basis}</p>
      <dl className="mt-3 divide-y divide-line/60">
        {sheet.fields.map((f) => (
          <div key={f.label} className="flex items-start justify-between gap-3 py-1.5 text-sm">
            <dt className="text-fg-muted min-w-0 break-words">{f.label}</dt>
            <dd className="flex items-center gap-1.5 text-right min-w-0">
              {f.missing ? (
                <span className="text-due text-xs">{f.note ?? "Missing"}</span>
              ) : (
                <>
                  <span className="text-fg break-words">{f.value}</span>
                  <button
                    aria-label={`Copy ${f.label}`}
                    className="p-1 text-fg-muted hover:text-fg cursor-pointer shrink-0"
                    onClick={() => {
                      void navigator.clipboard.writeText(f.value);
                      toast.success(`Copied ${f.label}`);
                    }}
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {sheet.table && sheet.table.rows.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs min-w-[480px]">
            <thead>
              <tr className="text-left text-fg-muted">
                {sheet.table.head.map((h) => (
                  <th key={h} className="py-1 pr-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line/60">
                  {r.map((c, j) => (
                    <td key={j} className="py-1 pr-2 text-fg-secondary">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

function DisclosureList({ disclosures, records }: { disclosures: DisclosureRow[]; records: G2Record[] }) {
  const [now] = useState(() => Date.now());
  const name = (id: string) => String((records.find((r) => r.id === id)?.data as Record<string, unknown> | undefined)?.name ?? "Director");
  return (
    <Card className="p-4 sm:p-5 space-y-3">
      <h3 className="text-sm font-semibold text-fg">Disclosure links</h3>
      <ul className="divide-y divide-line/60">
        {disclosures.map((d) => {
          const r = d.response ?? {};
          const interests = (r.interests as Array<Record<string, unknown>> | undefined) ?? [];
          return (
            <li key={d.id} className="py-2 text-sm space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-fg">{name(d.directorId)}</span>
                <Badge tone="neutral">{d.kind === "both" ? "MBP-1 + DIR-8" : d.kind.toUpperCase()}</Badge>
                <Badge tone={d.submittedAt ? "emerald" : Date.parse(d.expiresAt) < now ? "neutral" : "amber"}>
                  {d.submittedAt ? `Received ${fmt(d.submittedAt.slice(0, 10))}` : Date.parse(d.expiresAt) < now ? "Expired" : "Waiting"}
                </Badge>
              </div>
              {d.submittedAt && (
                <p className="text-xs text-fg-muted break-words">
                  Signed as {String(r.fullName ?? "")} at {String(r.place ?? "")}.{" "}
                  {r.noInterests ? "No interests declared." : interests.map((i) => `${String(i.entity)} (${String(i.nature)}${i.shareholdingPct != null ? `, ${String(i.shareholdingPct)}%` : ""})`).join("; ")}
                  {r.notDisqualified ? " Declared not disqualified (DIR-8)." : ""}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function BuybackModal({ slug, record, instruments, onClose }: { slug: string; record: G2Record; instruments: InstrumentRow[]; onClose: () => void }) {
  const data = record.data as Record<string, unknown>;
  const holdings = instruments.filter((i) => (i.kind === "equity" || i.kind === "ccps") && i.shares > 0);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [date, setDate] = useState(String(data.offerClosedOn ?? todayIndia()));
  const [busy, setBusy] = useState(false);
  const total = Object.values(qty).reduce((s, v) => s + (Number(v) || 0), 0);
  const target = Number(data.shares) || 0;
  async function submit() {
    setBusy(true);
    try {
      const res = await fetch(`/api/startups/${slug}/secretarial`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "buyback-execute",
          buybackId: record.id,
          date,
          lines: Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([instrumentId, v]) => ({ instrumentId, quantity: Number(v) })),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return void toast.error(j.error ?? "Couldn't record the buyback");
      toast.success("Buyback recorded: cap table and registers updated");
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Record the buyback on the cap table" description="Shares bought back are extinguished (s.68(7)). This reduces each seller's holding and adds the entries to the register of members and SH-10.">
      <div className="space-y-4">
        <Field label="Extinguished on">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="max-h-72 overflow-y-auto space-y-2">
          {holdings.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 text-fg-secondary break-words">
                {i.holder} · {i.series} <span className="text-fg-muted">({i.shares.toLocaleString("en-IN")} held)</span>
              </span>
              <Input className="w-32" inputMode="numeric" placeholder="0" value={qty[i.id] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [i.id]: e.target.value.replace(/[^\d]/g, "") }))} />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className={cn("text-xs tabular-nums", total === target ? "text-pos" : "text-due")}>
            {total.toLocaleString("en-IN")} of {target.toLocaleString("en-IN")} shares
          </span>
          <Button disabled={busy || total !== target} onClick={submit}>
            {busy ? "Recording…" : "Record buyback"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
