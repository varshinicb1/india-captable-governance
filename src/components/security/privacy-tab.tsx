"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { call, fmtDay, Panel } from "./shared";

interface Consent {
  id: string;
  subjectName: string;
  subjectEmail: string | null;
  noticeVersion: string;
  purposes: string[];
  method: string;
  givenOn: string;
  withdrawnOn: string | null;
}
interface Req {
  id: string;
  kind: string;
  subjectName: string;
  details: string;
  status: string;
  receivedOn: string;
  dueOn: string;
  resolvedOn: string | null;
  resolution: string | null;
}

const PURPOSES: Array<[string, string]> = [
  ["statutory_registers", "Statutory registers"],
  ["regulatory_filings", "MCA, RBI and tax filings"],
  ["esop_administration", "ESOP administration"],
  ["investor_communications", "Investor updates"],
  ["kyc", "KYC checks"],
];
const METHODS: Array<[string, string]> = [
  ["signed_form", "Signed form"],
  ["email", "Email"],
  ["in_app", "In the app"],
  ["board_record", "Board record"],
  ["other", "Other"],
];
const KINDS: Array<[string, string]> = [
  ["access", "Access to their data"],
  ["correction", "Correct or update data"],
  ["erasure", "Erase data"],
  ["nomination", "Nominate someone"],
  ["withdraw_consent", "Withdraw consent"],
  ["grievance", "Complaint"],
];
const label = (list: Array<[string, string]>, v: string) => list.find(([k]) => k === v)?.[1] ?? v;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Company workspace tab: DPDP Act consent records and data-rights requests, plus a one-click export of
 * everything held for the company.
 */
export function PrivacyTab({ slug, companyName }: { slug: string; companyName: string }) {
  const [data, setData] = useState<{ consents: Consent[]; requests: Req[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"consent" | "request" | null>(null);
  const base = `/api/startups/${encodeURIComponent(slug)}/privacy`;

  const load = useCallback(async () => {
    const r = await call<{ consents: Consent[]; requests: Req[] }>(base);
    if (r.ok) setData(r.json);
    else setError(r.json.error ?? "You can't see privacy records for this company.");
  }, [base]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const patch = async (body: unknown) => {
    const r = await call(base, "PATCH", body);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't update.");
    void load();
  };

  const open = data?.requests.filter((r) => r.status === "open" || r.status === "in_progress") ?? [];
  const overdue = open.filter((r) => r.dueOn < today());

  return (
    <div className="space-y-6">
      <Panel
        title="Export everything"
        description={`Download every record held for ${companyName}: cap table, share ledger, registers data, filings, drafts, data room, privacy records and audit trail, as CSV and JSON in one ZIP.`}
      >
        <a href={`${base}?export=zip`} className="btn btn-secondary">
          <Download className="h-3.5 w-3.5" /> Download company export
        </a>
        <p className="mt-3 text-xs text-fg-muted">For owners and admins. Stakeholder PAN and addresses are included, so keep the file safe.</p>
      </Panel>

      {error ? (
        <Panel title="Privacy (DPDP Act)">
          <p className="text-[13px] text-fg-muted">{error}</p>
        </Panel>
      ) : (
        <>
          <Panel
            title="Data-rights requests"
            description="When a shareholder, employee or director asks to see, correct or erase their data, or complains, log it here. You have up to 90 days to answer under the DPDP Rules 2025; statutory registers are kept as the Companies Act requires."
          >
            {overdue.length > 0 && (
              <p className="mb-4 text-[13px] font-medium text-late">
                {overdue.length} request{overdue.length > 1 ? "s are" : " is"} past the 90-day limit.
              </p>
            )}
            {!data ? (
              <p className="text-[13px] text-fg-muted">Loading…</p>
            ) : data.requests.length === 0 ? (
              <p className="text-[13px] text-fg-muted">No requests yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.requests.map((r) => {
                  const late = (r.status === "open" || r.status === "in_progress") && r.dueOn < today();
                  return (
                    <li key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] text-fg flex flex-wrap items-center gap-2">
                          {r.subjectName} · {label(KINDS, r.kind)}
                          <Badge tone={r.status === "done" ? "emerald" : r.status === "rejected" ? "neutral" : late ? "rose" : "amber"}>
                            {r.status === "in_progress" ? "In progress" : r.status === "done" ? "Done" : r.status === "rejected" ? "Declined" : late ? "Overdue" : "Open"}
                          </Badge>
                        </p>
                        <p className="text-xs text-fg-muted">
                          Received {fmtDay(r.receivedOn)} · {r.resolvedOn ? `closed ${fmtDay(r.resolvedOn)}` : <span className={late ? "text-late" : ""}>answer by {fmtDay(r.dueOn)}</span>}
                          {r.details && ` · ${r.details}`}
                        </p>
                      </div>
                      {(r.status === "open" || r.status === "in_progress") && (
                        <div className="w-full sm:w-44 shrink-0">
                          <Select
                            aria-label="Update status"
                            value=""
                            onChange={(e) => {
                              const status = e.target.value;
                              if (!status) return;
                              const resolution = status === "done" || status === "rejected" ? window.prompt("What did you do? (kept with the record)") ?? "" : null;
                              void patch({ type: "request", id: r.id, status, resolution });
                            }}
                          >
                            <option value="">Update…</option>
                            {r.status === "open" && <option value="in_progress">Working on it</option>}
                            <option value="done">Done</option>
                            <option value="rejected">Declined</option>
                          </Select>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <Button variant="secondary" className="mt-4" onClick={() => setMode("request")}>
              <Plus className="h-3.5 w-3.5" /> Log a request
            </Button>
          </Panel>

          <Panel title="Consent records" description="Proof of who agreed to your privacy notice, for which purposes and how. Record one when you add a stakeholder's personal details.">
            {!data ? null : data.consents.length === 0 ? (
              <p className="text-[13px] text-fg-muted">No consent records yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.consents.map((c) => (
                  <li key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] text-fg flex flex-wrap items-center gap-2">
                        {c.subjectName} {c.withdrawnOn && <Badge>Withdrawn {fmtDay(c.withdrawnOn)}</Badge>}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {c.purposes.map((p) => label(PURPOSES, p)).join(", ")} · {label(METHODS, c.method)} · {fmtDay(c.givenOn)} · notice {c.noticeVersion}
                      </p>
                    </div>
                    {!c.withdrawnOn && (
                      <Button size="sm" variant="ghost" onClick={() => window.confirm(`Mark ${c.subjectName}'s consent as withdrawn today?`) && patch({ type: "consent", id: c.id, withdrawnOn: today() })}>
                        Mark withdrawn
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Button variant="secondary" className="mt-4" onClick={() => setMode("consent")}>
              <Plus className="h-3.5 w-3.5" /> Record consent
            </Button>
          </Panel>
        </>
      )}

      <Modal open={mode !== null} onOpenChange={(o) => !o && setMode(null)} title={mode === "consent" ? "Record consent" : "Log a data-rights request"}>
        {mode && <PrivacyForm mode={mode} base={base} onDone={() => { setMode(null); void load(); }} />}
      </Modal>
    </div>
  );
}

function PrivacyForm({ mode, base, onDone }: { mode: "consent" | "request"; base: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState(today());
  const [purposes, setPurposes] = useState<string[]>(["statutory_registers", "regulatory_filings"]);
  const [method, setMethod] = useState("signed_form");
  const [kind, setKind] = useState("access");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const body =
      mode === "consent"
        ? { type: "consent", subjectName: name, subjectEmail: email || null, purposes, method, givenOn: date }
        : { type: "request", kind, subjectName: name, subjectEmail: email || null, details, receivedOn: date };
    const r = await call(base, "POST", body);
    setBusy(false);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't save.");
    toast.success("Saved.");
    onDone();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Person's name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} />
        </Field>
        <Field label="Email (optional)">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      </div>
      {mode === "consent" ? (
        <>
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-fg-secondary mb-1">Agreed purposes</legend>
            {PURPOSES.map(([p, l]) => (
              <label key={p} className="flex items-center gap-2 text-[13px] text-fg cursor-pointer">
                <input type="checkbox" className="h-4 w-4" checked={purposes.includes(p)} onChange={(e) => setPurposes((v) => (e.target.checked ? [...v, p] : v.filter((x) => x !== p)))} />
                {l}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="How">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Date given">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Request">
              <Select value={kind} onChange={(e) => setKind(e.target.value)}>
                {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Received on">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Details (optional)">
            <Textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} />
          </Field>
        </>
      )}
      <Button onClick={submit} disabled={busy || name.trim().length < 2}>
        Save
      </Button>
    </div>
  );
}
