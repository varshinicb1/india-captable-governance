"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Field, Input, Select } from "@/components/ui/primitives";
import { ENTITY_TYPES, GST_SCHEMES, STATES, TRADES } from "@/lib/books/setup";
import { NoticeTick } from "./consent-form";

export interface ConnectDefaults {
  /** Two-digit GST state code. */
  state: string;
  entityType: string;
  gstin: string;
}

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export function ConnectForm({ slug, companyName, linked, noticeUrl, defaults }: {
  slug: string;
  companyName: string;
  linked: boolean;
  noticeUrl: string;
  defaults: ConnectDefaults;
}) {
  const router = useRouter();
  const [form, setForm] = useState({ ...defaults, gstScheme: "", businessType: "", deductsTds: "", tan: "", pf: "", esi: "" });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { deductsTds, pf, esi, ...rest } = form;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/startups/${slug}/books/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...rest, deductsTds: deductsTds === "yes", pf: pf === "yes", esi: esi === "yes", agree }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; setupProblem?: string | null } | null;
    if (res?.ok && !data?.setupProblem) {
      toast.success(linked ? "Books setup saved" : "Books added");
      router.push(`/books/${slug}`);
      router.refresh();
      return;
    }
    // Connected but not finished: stay here with the reason, and let the page catch up with the new link.
    if (res?.ok) router.refresh();
    setError(data?.setupProblem ?? data?.error ?? "That didn't go through. Try again.");
    setBusy(false);
  };

  const choose = <option value="" disabled>Choose</option>;
  const options = (list: readonly { value: string; label: string }[]) => list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>);

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <section className="surface-card space-y-5 p-5 sm:p-6">
        <h2 className="section-title">About {companyName}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind of business">
            <Select required value={form.entityType} onChange={set("entityType")}>{choose}{options(ENTITY_TYPES)}</Select>
          </Field>
          <Field label="State">
            <Select required value={form.state} onChange={set("state")}>{choose}{options(STATES)}</Select>
          </Field>
          <Field label="Trade (optional)">
            <Select value={form.businessType} onChange={set("businessType")}><option value="">Not chosen</option>{options(TRADES)}</Select>
          </Field>
          <Field label="How it files GST">
            <Select required value={form.gstScheme} onChange={set("gstScheme")}>{choose}{options(GST_SCHEMES)}</Select>
          </Field>
          {form.gstScheme !== "none" && (
            <Field label="GSTIN">
              <Input required value={form.gstin} onChange={set("gstin")} maxLength={15} autoComplete="off" autoCapitalize="characters" />
            </Field>
          )}
          <Field label="Deducts TDS">
            <Select required value={form.deductsTds} onChange={set("deductsTds")}>{choose}{options(YES_NO)}</Select>
          </Field>
          {form.deductsTds === "yes" && (
            <Field label="TAN">
              <Input required value={form.tan} onChange={set("tan")} maxLength={10} autoComplete="off" autoCapitalize="characters" />
            </Field>
          )}
          <Field label="Registered for PF">
            <Select required value={form.pf} onChange={set("pf")}>{choose}{options(YES_NO)}</Select>
          </Field>
          <Field label="Registered for ESI">
            <Select required value={form.esi} onChange={set("esi")}>{choose}{options(YES_NO)}</Select>
          </Field>
        </div>
      </section>
      <section className="surface-card space-y-4 p-5 sm:p-6">
        <h2 className="section-title">What MyCA gets</h2>
        <p className="text-[14px] text-fg-secondary">
          The company&apos;s name and the answers above, and your name, email and role. The cap table, documents and payroll stay in Stakethread.
        </p>
        <NoticeTick noticeUrl={noticeUrl} checked={agree} onChange={setAgree} />
        {error && <p role="alert" className="text-[14px] font-medium text-fg">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={!agree || busy}>{busy ? "Saving…" : linked ? "Save setup" : "Add books"}</button>
      </section>
    </form>
  );
}
