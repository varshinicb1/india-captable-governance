"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { twoStepHref } from "@/lib/books/two-step";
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
  const [twoStep, setTwoStep] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const send = async (): Promise<Refusal | void> => {
    const { deductsTds, pf, esi, ...rest } = form;
    setBusy(true);
    setTwoStep(false);
    try {
      const res = await fetch(`/api/startups/${slug}/books/link`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...rest, deductsTds: deductsTds === "yes", pf: pf === "yes", esi: esi === "yes", agree }),
      });
      const data = (await res.json().catch(() => ({}))) as Refusal & { code?: string; setupProblem?: string | null };
      if (!res.ok) {
        setTwoStep(data.code === "NEEDS_TWO_STEP");
        return data;
      }
      if (data.setupProblem) {
        // Connected but not finished: stay here with the reason, and let the page catch up with the new link.
        router.refresh();
        return { error: data.setupProblem, details: { ...data.details, form: [data.setupProblem] } };
      }
      toast.success(linked ? "Books setup saved" : "Books added");
      router.push(`/books/${slug}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const choose = <option value="" disabled>Choose</option>;
  const options = (list: readonly { value: string; label: string }[]) => list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>);

  return (
    <CheckedForm onSend={send} className="max-w-2xl space-y-4">
      <section className="surface-card space-y-5 p-5 sm:p-6">
        <h2 className="section-title">About {companyName}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind of business" name="entityType">
            <Select required value={form.entityType} onChange={set("entityType")}>{choose}{options(ENTITY_TYPES)}</Select>
          </Field>
          <Field label="State" name="state">
            <Select required value={form.state} onChange={set("state")}>{choose}{options(STATES)}</Select>
          </Field>
          <Field label="Trade (optional)" name="businessType">
            <Select value={form.businessType} onChange={set("businessType")}><option value="">Not chosen</option>{options(TRADES)}</Select>
          </Field>
          <Field label="How it files GST" name="gstScheme">
            <Select required value={form.gstScheme} onChange={set("gstScheme")}>{choose}{options(GST_SCHEMES)}</Select>
          </Field>
          {form.gstScheme !== "none" && (
            <Field label="GSTIN" name="gstin">
              <Input required value={form.gstin} onChange={set("gstin")} maxLength={15} autoComplete="off" autoCapitalize="characters" />
            </Field>
          )}
          <Field label="Deducts TDS" name="deductsTds">
            <Select required value={form.deductsTds} onChange={set("deductsTds")}>{choose}{options(YES_NO)}</Select>
          </Field>
          {form.deductsTds === "yes" && (
            <Field label="TAN" name="tan">
              <Input required value={form.tan} onChange={set("tan")} maxLength={10} autoComplete="off" autoCapitalize="characters" />
            </Field>
          )}
          <Field label="Registered for PF" name="pf">
            <Select required value={form.pf} onChange={set("pf")}>{choose}{options(YES_NO)}</Select>
          </Field>
          <Field label="Registered for ESI" name="esi">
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
        {twoStep && <Link href={twoStepHref(`/books/${slug}/connect`)} className="block text-[14px] font-medium text-fg underline underline-offset-4">Set up two-step sign-in</Link>}
        <button type="submit" className="btn btn-primary" disabled={!agree || busy}>{busy ? "Saving…" : linked ? "Save setup" : "Add books"}</button>
      </section>
    </CheckedForm>
  );
}
