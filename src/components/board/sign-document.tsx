"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileSignature, Info, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { SignaturePad } from "./signature-pad";

interface SignView {
  company: { name: string; cin: string; logo: string | null } | null;
  envelope: {
    title: string;
    body: string;
    documentHash: string;
    version: number;
    kind: string;
    rule: string;
    ruleLabel: string;
    status: string;
    outcome: string | null;
    dueAt: string | null;
    sentBy: string;
    progress: { answered: number; total: number };
  };
  signer: { name: string; email: string; role: string; weight: number; interested: boolean; decision: string | null; decisionLabel: string | null; respondedAt: string | null; verification: string | null };
  choices: Array<{ value: string; label: string }>;
  emailCodes: boolean;
  accountVerified?: boolean;
  legal: { short: string; points: readonly string[] };
}

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) + " IST";
const NEGATIVE = new Set(["decline", "dissent", "against"]);

export function SignDocument({ token }: { token: string }) {
  const [view, setView] = useState<SignView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState("");
  const [comment, setComment] = useState("");
  const [kind, setKind] = useState<"typed" | "drawn">("typed");
  const [typed, setTyped] = useState("");
  const [drawn, setDrawn] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/sign/${encodeURIComponent(token)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) setError(data.error ?? "This link could not be opened.");
    else {
      setView(data);
      setDecision((d) => d || data.choices[0]?.value || "");
      setTyped((t) => t || data.signer.name);
    }
  }, [token]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const needsCode = view ? view.emailCodes && !view.accountVerified : false;

  const sendCode = async () => {
    setBusy(true);
    setFormError(null);
    const res = await fetch(`/api/sign/${encodeURIComponent(token)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "otp" }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) setFormError(data.error);
    else setOtpSent(true);
  };

  const submit = async () => {
    if (!view) return;
    setBusy(true);
    setFormError(null);
    const res = await fetch(`/api/sign/${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "respond",
        decision,
        comment,
        consent,
        otp,
        documentHash: view.envelope.documentHash,
        signatureKind: kind,
        signatureText: kind === "typed" ? typed : null,
        signatureImage: kind === "drawn" ? drawn : null,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFormError(data.error ?? "Could not record your response.");
      return;
    }
    setView({ ...view, ...data });
  };

  if (error) {
    return (
      <Shell>
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <Lock className="mx-auto h-8 w-8 text-fg-muted" />
          <p className="text-base font-semibold text-fg">Link not available</p>
          <p className="text-sm text-fg-secondary">{error}</p>
        </div>
      </Shell>
    );
  }
  if (!view) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Opening document…
        </div>
      </Shell>
    );
  }

  const { envelope: env, signer } = view;
  const open = env.status === "sent" && !signer.decision;
  const signatureOk = decision === "decline" ? true : kind === "typed" ? typed.trim().length >= 2 : Boolean(drawn);
  const canSubmit = open && decision && consent && signatureOk && (!needsCode || otp.trim().length === 6) && !busy;

  return (
    <Shell>
      <header className="space-y-1">
        {view.company && (
          <p className="eyebrow">
            {view.company.name}
            {view.company.cin ? ` · CIN ${view.company.cin}` : ""}
          </p>
        )}
        <h1 className="text-2xl font-semibold text-fg">{env.title}</h1>
        <p className="text-sm text-fg-secondary">
          {env.ruleLabel} · sent by {env.sentBy}
          {env.dueAt && env.status === "sent" ? ` · respond by ${fmt(env.dueAt)}` : ""}
        </p>
      </header>

      {signer.decision ? (
        <div className="rounded-2xl border border-pos/30 bg-pos-soft p-5 flex gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-pos mt-0.5" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-fg">
              {signer.decisionLabel} on {signer.respondedAt ? fmt(signer.respondedAt) : ""}
            </p>
            <p className="text-fg-secondary">Your response is recorded with the time, your IP address and a fingerprint of the exact text. You can close this page.</p>
            {env.outcome && <p className="text-fg-secondary">Result: {env.outcome}</p>}
          </div>
        </div>
      ) : env.status !== "sent" ? (
        <div className="rounded-2xl border border-line bg-surface-subtle p-5 text-sm text-fg-secondary">
          This document is closed for responses. {env.outcome}
        </div>
      ) : null}

      <article className="surface-card rounded-2xl p-5 sm:p-7">
        <pre className="whitespace-pre-wrap break-words font-[inherit] text-[15px] leading-relaxed text-fg">{env.body}</pre>
        <p className="mt-6 border-t border-line pt-3 font-mono text-[11px] leading-relaxed text-fg-muted break-all">
          Version {env.version} · SHA-256 {env.documentHash}
        </p>
      </article>

      {open && (
        <section className="surface-card rounded-2xl p-5 sm:p-7 space-y-5">
          <div>
            <h2 className="section-title">Your response</h2>
            <p className="text-xs text-fg-muted mt-1">
              Signing as {signer.name} ({signer.email}){signer.role ? `, ${signer.role}` : ""}
              {env.rule === "ordinary" || env.rule === "special" || env.rule === "consent_95" ? ` · ${signer.weight.toLocaleString("en-IN")} votes` : ""}
            </p>
            {signer.interested && <p className="text-xs text-due mt-1">You are marked as interested in this matter, so your vote is recorded but not counted (Sec 175, Sec 184).</p>}
          </div>

          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Your answer">
            {view.choices.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={decision === c.value}
                onClick={() => setDecision(c.value)}
                className={`btn btn-sm ${decision === c.value ? (NEGATIVE.has(c.value) ? "btn-danger" : "btn-primary") : "btn-secondary"}`}
              >
                {c.label.replace(/^Voted /, "Vote ").replace(/^Signed$/, "Sign").replace(/^Approved$/, "Approve").replace(/^Dissented$/, "Dissent").replace(/^Abstained$/, "Abstain").replace(/^Declined to sign$/, "Decline").replace(/^Asked for a board meeting$/, "Ask for a meeting")}
              </button>
            ))}
          </div>

          {decision !== "decline" && (
            <div className="space-y-3">
              <div className="inline-flex rounded-full border border-line p-0.5 text-xs" role="tablist">
                {(["typed", "drawn"] as const).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`rounded-full px-3.5 py-1.5 font-medium cursor-pointer ${kind === k ? "bg-fg text-canvas" : "text-fg-secondary"}`}>
                    {k === "typed" ? "Type" : "Draw"}
                  </button>
                ))}
              </div>
              {kind === "typed" ? (
                <div className="space-y-2">
                  <input className="field" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type your full name" maxLength={120} />
                  <p className="rounded-xl border border-line bg-white px-4 py-3 text-2xl text-[#111827] italic" style={{ fontFamily: "'Segoe Script','Brush Script MT','Snell Roundhand',cursive" }}>
                    {typed || " "}
                  </p>
                </div>
              ) : (
                <SignaturePad onChange={setDrawn} />
              )}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-fg-secondary">Comment (optional)</span>
            <textarea className="field" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>

          {needsCode && (
            <div className="rounded-xl border border-line bg-surface-subtle p-4 space-y-2">
              <p className="text-sm text-fg flex items-center gap-2">
                <Mail className="h-4 w-4 text-fg-muted" /> We&apos;ll email a 6-digit code to {signer.email} to confirm it&apos;s you.
              </p>
              <div className="flex flex-wrap gap-2">
                <input className="field max-w-[10rem] font-num tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} aria-label="Email code" />
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={sendCode}>
                  {otpSent ? "Send again" : "Email me a code"}
                </button>
              </div>
              {otpSent && <p className="text-xs text-fg-muted">Code sent. It expires in 10 minutes.</p>}
            </div>
          )}
          {view.accountVerified && (
            <p className="text-xs text-fg-muted flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-pos" /> You&apos;re signed in with this verified email, so no code is needed.
            </p>
          )}
          {!view.emailCodes && !view.accountVerified && (
            <p className="text-xs text-fg-muted">This link was shared with you privately. Your signature will be recorded with your IP address and device, and marked as verified by link only.</p>
          )}

          <label className="flex items-start gap-2.5 text-sm text-fg-secondary cursor-pointer">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--brand)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree to respond electronically. I have read the document above, and my typed or drawn signature has the same effect as my handwritten one for this document.</span>
          </label>

          {formError && <p className="text-sm text-late" role="alert">{formError}</p>}

          <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!canSubmit} onClick={submit}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
            <span>Submit my response</span>
          </button>
        </section>
      )}

      <details className="rounded-xl border border-line text-[13px] leading-relaxed text-fg-secondary">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-medium">
          <Info className="h-4 w-4 text-fg-muted shrink-0" /> Is this signature legally valid?
        </summary>
        <div className="px-4 pb-4 space-y-2">
          <p>{view.legal.short}</p>
          <ul className="list-disc pl-5 space-y-1">
            {view.legal.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      </details>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-canvas px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <p className="text-xs font-semibold text-fg-muted">Stakethread · secure signing</p>
        {children}
      </div>
    </main>
  );
}
