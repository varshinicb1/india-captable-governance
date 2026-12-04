"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, FileSignature, Plus, RefreshCw, X } from "lucide-react";
import { Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { AGREEMENT_LABEL, AGREEMENT_LEGAL_POINTS, agreementTemplate, RECOMMENDED_METHOD, type AgreementParty, type AgreementType } from "@/lib/esign/agreements";
import { DECISION_LABEL, VERIFICATION_LABEL, type Decision, type EnvelopeStatus, type Verification } from "@/lib/esign/labels";
import { isLeegalityMethod, METHOD_HINT, METHOD_LABEL, type SigningMethod } from "@/lib/esign/providers/methods";
import { quoteSigning } from "@/lib/esign/wallet/prices";
import { SendPrice, SigningBalance } from "./signing-balance";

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
  method: SigningMethod | null;
  filed: boolean;
}

interface ProviderView {
  method: SigningMethod;
  methodLabel: string;
  documentId: string;
  status: string;
  sandbox: boolean;
  signingOrder: boolean;
  stamp: { state: string | null; value: number | null; papers: Array<{ series: string; amount: string; serialNumber: string }> } | null;
  invites: Array<{ email: string; turn: "done" | "expired" | "can_sign" | "waiting"; expiresAt: string | null; certificateName: string | null; failureReason: string | null }>;
  filed: boolean;
}

interface StampOptions {
  groups: Array<{ number: string; name: string; state: string; max: number }>;
  series: Array<{ number: string; state: string; denomination: number; unused: number | null }>;
}

/** What the sender chose: the signing method, and for e-stamp, the stamp paper. */
interface MethodChoice {
  method: SigningMethod;
  stampGroup: string;
  stampValue: string;
  stampSeries: string;
  stampQuantity: string;
  copyMe: boolean;
}

function stampPayload(c: MethodChoice) {
  if (c.method !== "aadhaar_estamp") return null;
  if (c.stampGroup) return { kind: "group", group: c.stampGroup, value: Number(c.stampValue) };
  if (c.stampSeries) return { kind: "series", series: c.stampSeries, quantity: Number(c.stampQuantity) || 1 };
  return null;
}

/** The recommended method for a kind of document, falling back to what this deployment has. */
function defaultMethod(type: AgreementType, offered: SigningMethod[]): SigningMethod {
  const want = RECOMMENDED_METHOD[type];
  if (offered.includes(want)) return want;
  if (want !== "simple" && offered.includes("aadhaar")) return "aadhaar";
  return "simple";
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
  methods: SigningMethod[];
  usage: { used: number; cap: number } | null;
  wallet: { balancePaise: number } | null;
}

/** Balance and a way to open the top-up form, passed down to wherever a price is shown. */
interface Wallet {
  balancePaise: number | null;
  onTopUp: () => void;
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
  const [details, setDetails] = useState<Record<string, ProviderView | null>>({});
  const loadDetail = useCallback(
    (id: string) =>
      fetch(`/api/startups/${slug}/agreements?id=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { provider?: ProviderView | null } | null) => setDetails((d) => ({ ...d, [id]: j?.provider ?? null })))
        .catch(() => undefined),
    [slug],
  );
  const [sendChoice, setSendChoice] = useState<MethodChoice | null>(null);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceKey, setBalanceKey] = useState(0);
  const onBalance = useCallback((b: number) => setBalance(b), []);
  const wallet: Wallet = {
    balancePaise: balance ?? data?.wallet?.balancePaise ?? null,
    onTopUp: () => {
      setTopUpOpen(true);
      document.getElementById("signing-balance")?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
  };

  const act = async (id: string, action: "remind" | "void" | "send" | "sync" | "activate" | "reopen", extra: Record<string, unknown> = {}) => {
    setBusy(`${id}:${action}`);
    try {
      const url = `/api/startups/${slug}/agreements?id=${encodeURIComponent(id)}`;
      let payload: Record<string, unknown> = { action, ...extra };
      if (action === "send") {
        const choice = sendChoice ?? { method: "simple" as SigningMethod, stampGroup: "", stampValue: "", stampSeries: "", stampQuantity: "1", copyMe: true };
        payload = { ...payload, method: choice.method, stamp: stampPayload(choice), copyMe: choice.copyMe };
        if (isLeegalityMethod(choice.method) && data) {
          // The list only carries a preview of the text, so read the full agreement first.
          const d = (await fetch(url, { cache: "no-store" }).then((r) => r.json())) as { envelope?: { title: string; body: string; signers: Signer[] } };
          if (!d.envelope) return toast.error("Couldn't load the agreement.");
          payload.pdf = await pdfFor({ title: d.envelope.title, body: d.envelope.body, companyName: data.company.name, signers: d.envelope.signers });
        }
      }
      const res = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; delivery?: Delivery; changes?: number; message?: string; filed?: boolean };
      if (!res.ok) {
        if (res.status === 402) setBalanceKey((k) => k + 1);
        return toast.error(j.error ?? "Couldn't update the agreement.");
      }
      if (j.delivery) setDelivery(j.delivery);
      if (action === "send" || action === "void") setBalanceKey((k) => k + 1);
      toast.success(
        j.message ??
          (action === "void"
            ? "Agreement withdrawn."
            : action === "remind"
              ? "Reminder sent."
              : action === "sync"
                ? j.changes
                  ? `${j.changes} new response${j.changes === 1 ? "" : "s"} recorded.${j.filed ? " Signed copy filed in Documents." : ""}`
                  : "Up to date with Leegality."
                : "Sent for signature."),
      );
      void load();
      void loadDetail(id);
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
            Send a shareholders&apos; agreement, share transfer deed, resolution, certificate or offer letter to shareholders, directors and your CA/CS firm to
            sign electronically.
            {leegality
              ? " Routine papers use the free simple e-signature. For documents that must hold up, choose Aadhaar eSign, DSC or e-stamp paper through Leegality: the signed PDF and Leegality's audit trail are filed in Documents."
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
      {leegality && data.wallet && (
        <div id="signing-balance">
          <SigningBalance key={balanceKey} slug={slug} open={topUpOpen} onOpenChange={setTopUpOpen} onChanged={onBalance} />
        </div>
      )}
      {leegality && data.usage && data.usage.cap > 0 && (
        <p className="text-[13px] text-fg-muted">
          Aadhaar eSign and DSC this month: <span className="font-num">{data.usage.used}</span> of <span className="font-num">{data.usage.cap}</span> signatures used.
        </p>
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
          wallet={wallet}
          onDone={(d) => {
            setComposing(false);
            setBalanceKey((k) => k + 1);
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
                  <button
                    type="button"
                    className="w-full text-left flex flex-wrap items-center gap-3 cursor-pointer"
                    aria-expanded={open}
                    onClick={() => {
                      setOpenId(open ? null : e.id);
                      setSendChoice(null);
                      if (!open && e.provider === "leegality") void loadDetail(e.id);
                    }}
                  >
                    <FileSignature className="h-5 w-5 text-fg-muted" aria-hidden />
                    <span className="flex-1 min-w-[200px]">
                      <span className="block text-[14px] font-medium text-fg">{e.title}</span>
                      <span className="block text-xs text-fg-muted">
                        {STATUS[e.status] ?? e.status} · {signed} of {e.signers.length} signed · {e.method ? `${METHOD_LABEL[e.method]} · ` : ""}
                        {fmt(e.sentAt ?? e.createdAt)}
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
                              {e.provider === "leegality" && <th className="py-2 pr-3 font-medium">On Leegality</th>}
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
                                {e.provider === "leegality" && (
                                  <td className="py-2 pr-3 text-fg-secondary">
                                    <InviteCell
                                      invite={details[e.id]?.invites.find((i) => i.email === s.email.toLowerCase())}
                                      canWrite={data.canWrite && e.status === "sent"}
                                      busy={busy !== null}
                                      onRemind={() => void act(e.id, "remind", { email: s.email })}
                                      onActivate={() => void act(e.id, "activate", { email: s.email })}
                                    />
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-fg-muted break-all">Text fingerprint (SHA-256): {e.bodyHash}</p>
                      {e.provider === "leegality" && details[e.id] && <ProviderFacts p={details[e.id]!} />}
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
                            <div className="w-full space-y-3">
                              {data.methods.length > 1 && (
                                <MethodPicker
                                  slug={slug}
                                  methods={data.methods}
                                  value={sendChoice ?? { ...emptyChoice, method: "simple" }}
                                  onChange={setSendChoice}
                                  signers={e.signers.length}
                                  wallet={wallet}
                                />
                              )}
                              <Button size="sm" disabled={busy !== null} onClick={() => void act(e.id, "send")}>
                                {busy === `${e.id}:send` ? "Sending…" : "Send for signature"}
                              </Button>
                            </div>
                          )}
                          {e.status === "sent" && (
                            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void act(e.id, "remind")}>
                              Remind who hasn&apos;t signed
                            </Button>
                          )}
                          {e.status === "sent" && e.provider === "leegality" && details[e.id]?.invites.some((i) => i.turn === "expired") && (
                            <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" disabled={busy !== null} onClick={() => void act(e.id, "reopen", { days: 7 })}>
                              Re-open expired invitations for 7 days
                            </button>
                          )}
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

const emptyChoice: MethodChoice = { method: "simple", stampGroup: "", stampValue: "", stampSeries: "", stampQuantity: "1", copyMe: true };

const TURN_LABEL: Record<ProviderView["invites"][number]["turn"], string> = {
  done: "Finished",
  can_sign: "Can sign now",
  waiting: "Waiting for earlier signers",
  expired: "Invitation expired",
};

function InviteCell({
  invite,
  canWrite,
  busy,
  onRemind,
  onActivate,
}: {
  invite: ProviderView["invites"][number] | undefined;
  canWrite: boolean;
  busy: boolean;
  onRemind: () => void;
  onActivate: () => void;
}) {
  if (!invite) return <span className="text-fg-faint">…</span>;
  return (
    <span className="block space-y-0.5">
      <span className="block text-fg">{TURN_LABEL[invite.turn]}</span>
      {invite.certificateName && <span className="block">Name on certificate: {invite.certificateName}</span>}
      {invite.turn === "expired" && invite.failureReason && <span className="block">{invite.failureReason}</span>}
      {invite.turn !== "done" && invite.turn !== "expired" && invite.expiresAt && <span className="block font-num">Until {fmt(invite.expiresAt)}</span>}
      {canWrite && invite.turn === "can_sign" && (
        <button type="button" className="underline underline-offset-2 cursor-pointer" disabled={busy} onClick={onRemind}>
          Remind
        </button>
      )}
      {canWrite && invite.turn === "waiting" && (
        <button type="button" className="underline underline-offset-2 cursor-pointer" disabled={busy} onClick={onActivate}>
          Let them sign now
        </button>
      )}
    </span>
  );
}

function ProviderFacts({ p }: { p: ProviderView }) {
  return (
    <ul className="text-xs text-fg-secondary space-y-1">
      <li>
        Signed with {p.methodLabel} on Leegality{p.signingOrder ? ", one signer after another in the order listed" : ", all signers at once"}. Leegality document{" "}
        <span className="font-num">{p.documentId}</span>.
      </li>
      {p.stamp && (
        <li>
          E-stamp paper{p.stamp.state ? ` (${p.stamp.state})` : ""}
          {p.stamp.value ? (
            <>
              {" "}
              for <span className="font-num">₹{p.stamp.value.toLocaleString("en-IN")}</span>
            </>
          ) : null}
          {p.stamp.papers.length ? (
            <>
              : certificate no. <span className="font-num">{p.stamp.papers.map((x) => x.serialNumber).filter(Boolean).join(", ") || "pending"}</span>
            </>
          ) : (
            ": stamp certificate numbers appear here once Leegality attaches the paper."
          )}
        </li>
      )}
      {p.filed && <li>The signed PDF and Leegality&apos;s audit trail are filed in this company&apos;s Documents.</li>}
    </ul>
  );
}

/** Choose how signers prove who they are, and for e-stamp, which state's paper and how much duty. */
function MethodPicker({
  slug,
  methods,
  value,
  onChange,
  signers,
  wallet,
}: {
  slug: string;
  methods: SigningMethod[];
  value: MethodChoice;
  onChange: (c: MethodChoice) => void;
  signers: number;
  wallet: Wallet;
}) {
  const [stamps, setStamps] = useState<StampOptions | null>(null);
  const [stampError, setStampError] = useState<string | null>(null);
  const wantStamps = value.method === "aadhaar_estamp";
  useEffect(() => {
    if (!wantStamps || stamps || stampError) return;
    fetch(`/api/startups/${slug}/agreements?stamps=1`, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as StampOptions & { error?: string };
        if (!r.ok) return setStampError(j.error ?? "Couldn't load the stamp papers.");
        setStamps(j);
      })
      .catch(() => setStampError("Couldn't load the stamp papers."));
  }, [wantStamps, stamps, stampError, slug]);
  const group = stamps?.groups.find((g) => g.number === value.stampGroup);
  const series = stamps?.series.find((x) => x.number === value.stampSeries);
  const quote = useMemo(() => {
    if (!isLeegalityMethod(value.method)) return null;
    if (value.method !== "aadhaar_estamp") return quoteSigning(value.method, signers, null);
    if (value.stampGroup) return quoteSigning(value.method, signers, { dutyPaise: (Number(value.stampValue) || 0) * 100, papers: 1 });
    if (series) return quoteSigning(value.method, signers, { dutyPaise: series.denomination * 100, papers: Number(value.stampQuantity) || 1 });
    return quoteSigning(value.method, signers, null);
  }, [value, signers, series]);

  return (
    <fieldset className="space-y-2">
      <legend className="text-[14px] font-medium text-fg">How signers sign</legend>
      <div className="space-y-2">
        {methods.map((m) => (
          <label key={m} className="flex items-start gap-2 cursor-pointer">
            <input type="radio" name="signing-method" className="mt-1" checked={value.method === m} onChange={() => onChange({ ...value, method: m })} />
            <span>
              <span className="block text-[14px] text-fg">{METHOD_LABEL[m]}</span>
              <span className="block text-xs text-fg-muted">{METHOD_HINT[m]}</span>
            </span>
          </label>
        ))}
      </div>
      {wantStamps && (
        <div className="grid gap-4 sm:grid-cols-2 pt-1">
          {stampError && <p className="text-[13px] text-fg-secondary sm:col-span-2">{stampError}</p>}
          {!stamps && !stampError && <p className="text-[13px] text-fg-muted sm:col-span-2">Loading stamp papers…</p>}
          {stamps && stamps.groups.length > 0 && (
            <>
              <Field label="State of the stamp paper">
                <Select value={value.stampGroup} onChange={(e) => onChange({ ...value, stampGroup: e.target.value, stampSeries: "" })}>
                  <option value="">Choose a state</option>
                  {stamps.groups.map((g) => (
                    <option key={g.number} value={g.number}>
                      {g.state || g.name} ({g.number})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Stamp duty (₹)" hint={group?.max ? `Up to ₹${group.max.toLocaleString("en-IN")} for this state on Leegality.` : "Confirm the duty for this document with your CA or lawyer."}>
                <Input inputMode="numeric" value={value.stampValue} onChange={(e) => onChange({ ...value, stampValue: e.target.value.replace(/[^0-9]/g, "").slice(0, 8) })} />
              </Field>
            </>
          )}
          {stamps && stamps.groups.length === 0 && stamps.series.length > 0 && (
            <>
              <Field label="Stamp paper">
                <Select value={value.stampSeries} onChange={(e) => onChange({ ...value, stampSeries: e.target.value, stampGroup: "" })}>
                  <option value="">Choose stamp paper</option>
                  {stamps.series.map((x) => (
                    <option key={x.number} value={x.number}>
                      {x.state}, ₹{x.denomination.toLocaleString("en-IN")}
                      {x.unused !== null ? ` (${x.unused} left)` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Number of stamp papers">
                <Input type="number" min={1} max={99} value={value.stampQuantity} onChange={(e) => onChange({ ...value, stampQuantity: e.target.value })} />
              </Field>
            </>
          )}
          {stamps && stamps.groups.length === 0 && stamps.series.length === 0 && (
            <p className="text-[13px] text-fg-secondary sm:col-span-2">No e-stamp paper is stocked on Leegality yet. Ask support to add your state.</p>
          )}
          <p className="text-xs text-fg-muted sm:col-span-2">
            Stamp duty depends on the state and the document. Stakethread does not calculate it, and paper under the right duty can&apos;t be used as evidence until
            the shortfall and penalty are paid.
          </p>
        </div>
      )}
      {quote && signers > 0 && <SendPrice quote={quote} balancePaise={wallet.balancePaise} onTopUp={wallet.onTopUp} />}
      {isLeegalityMethod(value.method) && (
        <label className="flex items-center gap-2 text-[13px] text-fg-secondary cursor-pointer">
          <input type="checkbox" checked={value.copyMe} onChange={(e) => onChange({ ...value, copyMe: e.target.checked })} />
          Email me the signed copy from Leegality when everyone has signed
        </label>
      )}
    </fieldset>
  );
}

interface Row extends AgreementParty {
  key: string;
  picked: boolean;
  fixed: boolean;
}

function Composer({ slug, data, wallet, onDone }: { slug: string; data: Loaded; wallet: Wallet; onDone: (delivery: Delivery | null) => void }) {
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
  const [choice, setChoice] = useState<MethodChoice>(() => ({ ...emptyChoice, method: defaultMethod("shareholders_agreement", data.methods) }));
  const [methodTouched, setMethodTouched] = useState(false);
  const leegality = isLeegalityMethod(choice.method);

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
      if (send && choice.method === "aadhaar_estamp" && !stampPayload(choice)) {
        setSaving(false);
        return toast.error("Choose the state and stamp duty for the e-stamp paper.");
      }
      const pdf = send && leegality ? await pdfFor({ title, body, companyName: data.company.name, signers }, attached) : undefined;
      const res = await fetch(`/api/startups/${slug}/agreements`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, title, body, signers, dueDays, send, pdf, method: choice.method, stamp: stampPayload(choice), copyMe: choice.copyMe }),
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
              if (!methodTouched) setChoice((c) => ({ ...c, method: defaultMethod(t, data.methods) }));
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
      {data.methods.length > 1 && (
        <MethodPicker
          slug={slug}
          methods={data.methods}
          value={choice}
          onChange={(c) => {
            setChoice(c);
            setMethodTouched(true);
          }}
          signers={rows.filter((r) => r.picked).length}
          wallet={wallet}
        />
      )}
      {leegality && (
        <Field label="Final PDF (optional)">
          <input
            type="file"
            accept="application/pdf"
            className="text-[13px] text-fg-secondary"
            onChange={(e) => setAttached(e.target.files?.[0] ?? null)}
          />
          <p className="text-xs text-fg-muted mt-1">
            If your lawyer has a final PDF, attach it and signers sign that file. Otherwise the text above is turned into a PDF.
            {choice.method === "aadhaar_estamp" ? " Leegality adds the e-stamp paper as the first page." : " If you bought e-stamp paper yourself, include it as a page of the PDF."}
          </p>
        </Field>
      )}
      <div className="flex flex-wrap items-center justify-end gap-4">
        <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" disabled={saving} onClick={() => void submit(false)}>
          Save as draft
        </button>
        <Button onClick={() => void submit(true)} disabled={saving}>
          {saving ? "Sending…" : leegality ? `Send for ${METHOD_LABEL[choice.method]}` : "Send for signature"}
        </Button>
      </div>
    </Card>
  );
}
