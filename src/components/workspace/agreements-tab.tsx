"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, FileSignature, Plus, RefreshCw, X } from "lucide-react";
import { Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { AGREEMENT_LABEL, AGREEMENT_LEGAL_POINTS, agreementTemplate, type AgreementParty, type AgreementType } from "@/lib/esign/agreements";
import { DECISION_LABEL, VERIFICATION_LABEL, type Decision, type EnvelopeStatus, type Verification } from "@/lib/esign/labels";

interface Signer {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  decision: Decision | null;
  verification: Verification | null;
  respondedAt: string | null;
  viewedAt: string | null;
  ip: string | null;
}

interface Envelope {
  id: string;
  title: string;
  status: EnvelopeStatus;
  createdAt: string;
  sentAt: string | null;
  dueAt: string | null;
  bodyHash: string;
  signers: Signer[];
  provider: "leegality" | null;
}

interface Suggestion {
  name: string;
  email: string;
  role: string;
}

interface Loaded {
  envelopes: Envelope[];
  suggestions: { shareholders: (Suggestion & { shares: number })[]; directors: (Suggestion & { din: string | null })[] };
  canWrite: boolean;
  emailCodes: boolean;
  company: { name: string; cin: string; city: string; state: string };
  provider: "builtin" | "leegality";
  providerSandbox: boolean | null;
}

/** Builds the PDF Leegality needs from the agreement text (or uses the one the company attached). */
async function pdfFor(x: { title: string; body: string; companyName: string; signers: Array<{ name: string; role: string }> }, attached?: File | null): Promise<string> {
  const { buildAgreementPdf, blobToBase64 } = await import("@/lib/esign/agreement-pdf");
  return blobToBase64(attached ?? (await buildAgreementPdf(x)));
}

type Delivery = { name: string; email: string; url: string | null; emailed: boolean }[];

const STATUS: Record<string, string> = {
  draft: "Draft",
  sent: "Out for signature",
  completed: "Signed by everyone",
  failed: "Declined",
  voided: "Withdrawn",
  passed: "Passed",
  referred_to_meeting: "Referred to a meeting",
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "");

/**
 * Agreements tab: shareholders' agreements, deal memos and other documents that shareholders,
 * directors and the company's CA/CS firm sign electronically. Each signer gets a private link,
 * signs with an email code where email is set up, and every step is on the audit trail.
 */
export function AgreementsTab({ slug }: { slug: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [composing, setComposing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);

  const load = useCallback(
    () =>
      fetch(`/api/startups/${slug}/agreements`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: Loaded | null) => j && setData(j))
        .catch(() => undefined),
    [slug],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const [busy, setBusy] = useState<string | null>(null);
  const act = async (id: string, action: "remind" | "void" | "send" | "sync") => {
    setBusy(`${id}:${action}`);
    try {
      const url = `/api/startups/${slug}/agreements?id=${encodeURIComponent(id)}`;
      let pdf: string | undefined;
      if (action === "send" && data?.provider === "leegality") {
        // The list only carries a preview of the text, so read the full agreement first.
        const d = (await fetch(url, { cache: "no-store" }).then((r) => r.json())) as { envelope?: { title: string; body: string; signers: Signer[] } };
        if (!d.envelope) return toast.error("Couldn't load the agreement.");
        pdf = await pdfFor({ title: d.envelope.title, body: d.envelope.body, companyName: data.company.name, signers: d.envelope.signers });
      }
      const res = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, pdf }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; delivery?: Delivery; changes?: number };
      if (!res.ok) return toast.error(j.error ?? "Couldn't update the agreement.");
      if (j.delivery) setDelivery(j.delivery);
      toast.success(
        action === "void"
          ? "Agreement withdrawn."
          : action === "remind"
            ? "Reminder sent."
            : action === "sync"
              ? j.changes
                ? `${j.changes} new response${j.changes === 1 ? "" : "s"} recorded.`
                : "Up to date with Leegality."
              : "Sent for signature.",
      );
      void load();
    } finally {
      setBusy(null);
    }
  };
  const leegality = data?.provider === "leegality";

  if (!data) return <p className="text-sm text-fg-muted">Loading agreements…</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="section-title text-fg">Agreements</h3>
          <p className="text-sm text-fg-secondary mt-1">
            Send a shareholders&apos; agreement, deal memo or any agreement to shareholders, directors and your CA/CS firm to sign electronically.
            {leegality
              ? " Each person signs on Leegality with Aadhaar eSign, and the signed PDF and Leegality's audit trail are kept with the agreement."
              : " Each person gets a private link; who signed, when and from which IP is kept on the audit trail."}
          </p>
        </div>
        {data.canWrite && !composing && (
          <Button onClick={() => setComposing(true)}>
            <Plus className="h-4 w-4" aria-hidden /> New agreement
          </Button>
        )}
      </div>

      {leegality && data.providerSandbox && (
        <p className="text-[13px] text-fg-secondary">Leegality is in sandbox mode: signatures are test signatures and are not legally binding.</p>
      )}

      {!leegality && !data.emailCodes && (
        <p className="text-[13px] text-fg-secondary">
          Email isn&apos;t set up yet, so signers can&apos;t get a one-time code. You&apos;ll get each person&apos;s private link to send yourself, and the
          signing certificate will say the signature rests on the link alone.
        </p>
      )}

      {composing && (
        <Composer
          slug={slug}
          data={data}
          onDone={(d) => {
            setComposing(false);
            if (d) setDelivery(d);
            void load();
          }}
        />
      )}

      {delivery && delivery.some((d) => d.url) && (
        <Card className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="section-title text-fg">{leegality ? "Signing links" : "Send these links yourself"}</h4>
              <p className="text-[13px] text-fg-muted">
                {leegality ? "Leegality has emailed each signer. You can also send a link yourself; each one is private to one signer." : "Each link is private to one signer. Send it to that person only."}
              </p>
            </div>
            <button type="button" aria-label="Close" className="text-fg-muted hover:text-fg cursor-pointer" onClick={() => setDelivery(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <ul className="divide-y divide-line">
            {delivery
              .filter((d) => d.url)
              .map((d) => (
                <li key={d.email} className="py-2 flex flex-wrap items-center gap-3">
                  <span className="text-[13px] text-fg flex-1 min-w-[160px]">
                    {d.name} <span className="text-fg-muted">{d.email}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(d.url!);
                      toast.success(`Link for ${d.name} copied.`);
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden /> Copy link
                  </Button>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {data.envelopes.length === 0 && !composing ? (
        <Card className="p-6">
          <p className="text-sm text-fg-secondary">No agreements yet. Start one from a shareholders&apos; agreement or deal memo draft.</p>
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <ul className="divide-y divide-line">
            {data.envelopes.map((e) => {
              const signed = e.signers.filter((s) => s.decision === "sign").length;
              const open = openId === e.id;
              return (
                <li key={e.id} className="px-5 py-4">
                  <button type="button" className="w-full text-left flex flex-wrap items-center gap-3 cursor-pointer" aria-expanded={open} onClick={() => setOpenId(open ? null : e.id)}>
                    <FileSignature className="h-5 w-5 text-fg-muted" aria-hidden />
                    <span className="flex-1 min-w-[200px]">
                      <span className="block text-[14px] font-medium text-fg">{e.title}</span>
                      <span className="block text-xs text-fg-muted">
                        {STATUS[e.status] ?? e.status} · {signed} of {e.signers.length} signed · {fmt(e.sentAt ?? e.createdAt)}
                      </span>
                    </span>
                  </button>
                  {open && (
                    <div className="mt-3 space-y-3">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="text-fg-muted">
                            <tr>
                              <th className="py-2 pr-3 font-medium">Signer</th>
                              <th className="py-2 pr-3 font-medium">Status</th>
                              <th className="py-2 pr-3 font-medium">How identity was checked</th>
                              <th className="py-2 pr-3 font-medium">When and from</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {e.signers.map((s) => (
                              <tr key={s.id} className="align-top">
                                <td className="py-2 pr-3">
                                  <span className="text-fg">{s.name}</span>
                                  <span className="block text-fg-muted">
                                    {s.role} · {s.email}
                                  </span>
                                </td>
                                <td className="py-2 pr-3 text-fg">{s.decision ? DECISION_LABEL[s.decision] : s.viewedAt ? "Opened" : "Not opened"}</td>
                                <td className="py-2 pr-3 text-fg-secondary">{s.verification ? VERIFICATION_LABEL[s.verification] : ""}</td>
                                <td className="py-2 pr-3 text-fg-secondary font-num">
                                  {fmt(s.respondedAt)}
                                  {s.ip ? <span className="block">{s.ip}</span> : null}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-fg-muted break-all">Text fingerprint (SHA-256): {e.bodyHash}</p>
                      {e.provider === "leegality" && (
                        <div className="flex flex-wrap items-center gap-4">
                          <a className="text-[13px] text-fg-secondary underline underline-offset-2 inline-flex items-center gap-1" href={`/api/startups/${slug}/agreements?id=${encodeURIComponent(e.id)}&download=signed`}>
                            <Download className="h-3.5 w-3.5" aria-hidden /> {e.status === "completed" ? "Signed PDF" : "PDF so far"}
                          </a>
                          {e.status === "completed" && (
                            <a className="text-[13px] text-fg-secondary underline underline-offset-2 inline-flex items-center gap-1" href={`/api/startups/${slug}/agreements?id=${encodeURIComponent(e.id)}&download=audit`}>
                              <Download className="h-3.5 w-3.5" aria-hidden /> Leegality audit trail
                            </a>
                          )}
                          {e.status === "sent" && (
                            <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 inline-flex items-center gap-1 cursor-pointer" disabled={busy !== null} onClick={() => void act(e.id, "sync")}>
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Check for new signatures
                            </button>
                          )}
                        </div>
                      )}
                      {data.canWrite && (
                        <div className="flex flex-wrap items-center gap-4">
                          {e.status === "draft" && (
                            <Button size="sm" disabled={busy !== null} onClick={() => void act(e.id, "send")}>
                              {busy === `${e.id}:send` ? "Sending…" : "Send for signature"}
                            </Button>
                          )}
                          {e.status === "sent" && e.provider !== "leegality" && <Button size="sm" variant="secondary" onClick={() => void act(e.id, "remind")}>Remind who hasn&apos;t signed</Button>}
                          {(e.status === "sent" || e.status === "draft") && (
                            <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" onClick={() => void act(e.id, "void")}>
                              Withdraw
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <details className="text-sm text-fg-secondary">
        <summary className="cursor-pointer text-fg">Is an electronic signature valid for these agreements?</summary>
        <ul className="mt-2 space-y-1.5 list-disc pl-5">
          {AGREEMENT_LEGAL_POINTS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

interface Row extends AgreementParty {
  key: string;
  picked: boolean;
  fixed: boolean;
}

function Composer({ slug, data, onDone }: { slug: string; data: Loaded; onDone: (delivery: Delivery | null) => void }) {
  const [type, setType] = useState<AgreementType>("shareholders_agreement");
  const initialRows = useMemo<Row[]>(() => {
    const seen = new Set<string>();
    const rows: Row[] = [];
    for (const p of [...data.suggestions.directors, ...data.suggestions.shareholders]) {
      const k = p.name.trim().toLowerCase();
      if (seen.has(k)) {
        // Someone who is both a director and a shareholder signs once, in both capacities.
        const r = rows.find((x) => x.name.trim().toLowerCase() === k);
        if (r && !r.role.includes(p.role)) r.role = `${r.role} and ${p.role.toLowerCase()}`;
        continue;
      }
      seen.add(k);
      rows.push({ key: `s-${rows.length}`, name: p.name, email: p.email, role: p.role, picked: type !== "deal_memo" || p.role === "Director", fixed: true });
    }
    return rows;
    // Suggestions only change on reload; type changes re-pick below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.suggestions]);
  const [rows, setRows] = useState<Row[]>(initialRows);
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const draftFor = useCallback(
    (t: AgreementType, rs: Row[]) =>
      agreementTemplate(t, { companyName: data.company.name, cin: data.company.cin, city: data.company.city, state: data.company.state, dateLabel: today, parties: rs.filter((r) => r.picked && r.name.trim()) }),
    [data.company, today],
  );
  const [title, setTitle] = useState(() => draftFor("shareholders_agreement", initialRows).title);
  const [body, setBody] = useState(() => draftFor("shareholders_agreement", initialRows).body);
  const [edited, setEdited] = useState(false);
  const [dueDays, setDueDays] = useState(14);
  const [saving, setSaving] = useState(false);
  const [attached, setAttached] = useState<File | null>(null);
  const leegality = data.provider === "leegality";

  const regenerate = (t: AgreementType, rs: Row[]) => {
    if (edited) return;
    const d = draftFor(t, rs);
    setTitle(d.title);
    setBody(d.body);
  };

  const update = (key: string, patch: Partial<Row>) =>
    setRows((prev) => {
      const next = prev.map((r) => (r.key === key ? { ...r, ...patch } : r));
      if ("picked" in patch) regenerate(type, next);
      return next;
    });

  const submit = async (send: boolean) => {
    const signers = rows.filter((r) => r.picked).map((r) => ({ name: r.name.trim(), email: r.email.trim(), role: r.role.trim() || "Signatory" }));
    const missing = signers.find((s) => !s.email);
    if (missing) return toast.error(`Add an email for ${missing.name || "every signer"}.`);
    if (attached && attached.size > 15 * 1024 * 1024) return toast.error("The PDF is larger than 15 MB.");
    setSaving(true);
    try {
      const pdf = send && leegality ? await pdfFor({ title, body, companyName: data.company.name, signers }, attached) : undefined;
      const res = await fetch(`/api/startups/${slug}/agreements`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, title, body, signers, dueDays, send, pdf }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; delivery?: Delivery };
      if (!res.ok) return toast.error(j.error ?? "Couldn't save the agreement.");
      if (j.error) {
        // Saved as a draft, but sending failed.
        toast.error(`Saved as a draft. ${j.error}`);
        return onDone(null);
      }
      toast.success(send ? "Sent for signature." : "Draft saved.");
      onDone(j.delivery ?? null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h4 className="section-title text-fg">New agreement</h4>
        <button type="button" aria-label="Close" className="text-fg-muted hover:text-fg cursor-pointer" onClick={() => onDone(null)}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind of agreement">
          <Select
            value={type}
            onChange={(e) => {
              const t = e.target.value as AgreementType;
              setType(t);
              regenerate(t, rows);
            }}
          >
            {(Object.keys(AGREEMENT_LABEL) as AgreementType[]).map((t) => (
              <option key={t} value={t}>
                {AGREEMENT_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Days to sign">
          <Input type="number" min={1} max={60} value={dueDays} onChange={(e) => setDueDays(Math.min(60, Math.max(1, Number(e.target.value) || 14)))} />
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[14px] font-medium text-fg">Who signs</legend>
        {rows.length === 0 && <p className="text-[13px] text-fg-muted">No directors or shareholders on record yet. Add signers below.</p>}
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-2">
              <input type="checkbox" aria-label={`Include ${r.name || "signer"}`} checked={r.picked} onChange={(e) => update(r.key, { picked: e.target.checked })} />
              {r.fixed ? (
                <span className="text-[14px] text-fg min-w-[140px]">{r.name}</span>
              ) : (
                <Input aria-label="Name" placeholder="Full name" value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="w-44" />
              )}
              <Input aria-label={`Email for ${r.name || "signer"}`} placeholder="Email" value={r.email} onChange={(e) => update(r.key, { email: e.target.value })} className="w-56" />
              <Input aria-label={`Capacity of ${r.name || "signer"}`} value={r.role} onChange={(e) => update(r.key, { role: e.target.value })} className="w-48" />
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer"
          onClick={() => setRows((prev) => [...prev, { key: `n-${Date.now()}`, name: "", email: "", role: "Investor", picked: true, fixed: false }])}
        >
          Add someone else (an investor, your CA/CS firm, a witness)
        </button>
      </fieldset>

      <Field label="Title">
        <Input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setEdited(true);
          }}
        />
      </Field>
      <Field label="Text everyone signs">
        <textarea
          className="field min-h-[280px] font-sans text-[13px] leading-relaxed"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setEdited(true);
          }}
        />
      </Field>
      {leegality && (
        <Field label="Final PDF (optional)">
          <input
            type="file"
            accept="application/pdf"
            className="text-[13px] text-fg-secondary"
            onChange={(e) => setAttached(e.target.files?.[0] ?? null)}
          />
          <p className="text-xs text-fg-muted mt-1">
            If your lawyer has a final PDF, attach it and signers sign that file. Otherwise the text above is turned into a PDF. Attach the e-stamp certificate
            as a page of the PDF.
          </p>
        </Field>
      )}
      <div className="flex flex-wrap items-center justify-end gap-4">
        <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" disabled={saving} onClick={() => void submit(false)}>
          Save as draft
        </button>
        <Button onClick={() => void submit(true)} disabled={saving}>
          {saving ? "Sending…" : "Send for signature"}
        </Button>
      </div>
    </Card>
  );
}
