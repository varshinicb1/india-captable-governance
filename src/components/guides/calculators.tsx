"use client";

import { useId, useState, type ReactNode } from "react";
import { fmtDay, fmtInr } from "@/lib/format";
import {
  annualDates,
  CAPITAL_SLABS,
  estimateFcGprFee,
  estimateMcaFee,
  EXTENSION,
  FEE_FORMS,
  isAnnualForm,
  isDate,
  mgt14Due,
  pas3Due,
  type AllotmentRoute,
  type FeeForm,
} from "@/lib/guides/calc";

/**
 * The guides' calculators. Each starts on a worked example, so the first HTML already holds a real answer, and
 * nothing depends on today's date (which would differ between server and browser).
 */

const FIELD = "field h-12! text-[16px]!";

function Panel({ inputs, result }: { inputs: ReactNode; result: ReactNode }) {
  return (
    <div className="surface-card grid overflow-hidden rounded-3xl lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-5 p-5 sm:p-8">{inputs}</div>
      <div role="status" className="border-t border-line bg-surface-subtle/70 p-5 sm:p-8 lg:border-t-0 lg:border-l">
        {result}
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-fg">
        {label}
      </label>
      {children(id, hint ? `${id}-hint` : undefined)}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-relaxed text-fg-secondary">
          {hint}
        </p>
      )}
    </div>
  );
}

function DateField({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} hint={hint}>
      {(id, h) => <input id={id} aria-describedby={h} type="date" min="2000-01-01" max="2100-12-31" value={value} onChange={(e) => onChange(e.target.value)} className={FIELD} />}
    </Field>
  );
}

function SelectField({ label, hint, value, onChange, options }: { label: string; hint?: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <Field label={label} hint={hint}>
      {(id, h) => (
        <select id={id} aria-describedby={h} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Big({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div>
      <p className="text-[14px] text-fg-secondary">{label}</p>
      <p className="font-num mt-1 text-[30px] font-semibold leading-tight tracking-[-0.02em] text-fg sm:text-[36px]">{value}</p>
      {note && <p className="mt-2 text-[14.5px] leading-relaxed text-fg-secondary">{note}</p>}
    </div>
  );
}

function Lines({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="mt-6 divide-y divide-line border-y border-line text-[15px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-3">
          <dt className="text-fg-secondary">{k}</dt>
          <dd className="font-num text-right font-medium text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const Missing = () => <p className="text-[15px] leading-relaxed text-fg-secondary">Fill in every box with a full date or amount to see the result.</p>;
const days = (n: number) => (n === 1 ? "1 day" : `${n.toLocaleString("en-IN")} days`);

/** AGM date to AOC-4 and MGT-7 dates. */
export function AnnualDatesCalculator() {
  const [agm, setAgm] = useState("2026-09-30");
  const d = isDate(agm) ? annualDates(agm) : null;
  return (
    <Panel
      inputs={
        <DateField label="Date of your annual general meeting (AGM)" hint="If no AGM was held, use the last date it should have been held." value={agm} onChange={setAgm} />
      }
      result={
        d ? (
          <>
            <Big label="File AOC-4 by" value={fmtDay(d.aoc4)} note="30 days, counting the day of the meeting as day one." />
            <div className="mt-6 border-t border-line pt-6">
              <Big label="File MGT-7 or MGT-7A by" value={fmtDay(d.mgt7)} note="60 days from the meeting." />
            </div>
            <p className="mt-6 text-[14px] leading-relaxed text-fg-secondary">These are the usual dates, before any extension by the MCA.</p>
          </>
        ) : (
          <Missing />
        )
      }
    />
  );
}

export function Pas3Calculator() {
  const [on, setOn] = useState("2027-01-05");
  const [route, setRoute] = useState<AllotmentRoute>("private-placement");
  return (
    <Panel
      inputs={
        <>
          <DateField label="Date the board allotted the shares" value={on} onChange={setOn} />
          <SelectField
            label="How the shares were issued"
            hint="A funding round with a new investor is usually a private placement."
            value={route}
            onChange={(v) => setRoute(v as AllotmentRoute)}
            options={[
              { value: "private-placement", label: "Private placement" },
              { value: "other", label: "Rights issue, bonus issue or ESOP exercise" },
            ]}
          />
        </>
      }
      result={
        isDate(on) ? (
          <Big
            label="File PAS-3 by"
            value={fmtDay(pas3Due(on, route))}
            note={route === "private-placement" ? "15 days from the allotment. The money raised can't be used until PAS-3 is filed." : "30 days from the allotment."}
          />
        ) : (
          <Missing />
        )
      }
    />
  );
}

export function Mgt14Calculator() {
  const [on, setOn] = useState("2027-01-05");
  return (
    <Panel
      inputs={<DateField label="Date the resolution was passed" hint="For a special resolution, the date of the general meeting." value={on} onChange={setOn} />}
      result={
        isDate(on) ? (
          <Big
            label="File MGT-14 by"
            value={fmtDay(mgt14Due(on))}
            note="30 days after the resolution. If it approves a private placement, file it before you send the offer letters, even if that is sooner."
          />
        ) : (
          <Missing />
        )
      }
    />
  );
}

export function FcGprCalculator() {
  const [issued, setIssued] = useState("2027-01-05");
  const [filed, setFiled] = useState("2027-05-20");
  const [amount, setAmount] = useState("50000000");
  const r = estimateFcGprFee({ issued, filed, amount: Number(amount) });
  return (
    <Panel
      inputs={
        <>
          <DateField label="Date the shares were issued" value={issued} onChange={setIssued} />
          <Field label="Amount received for those shares, in rupees" hint={Number(amount) > 0 ? fmtInr(Number(amount)) : undefined}>
            {(id, h) => <input id={id} aria-describedby={h} type="text" inputMode="numeric" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={FIELD} />}
          </Field>
          <DateField label="Date you file, or plan to file" value={filed} onChange={setFiled} />
        </>
      }
      result={
        r ? (
          <>
            <Big label="File FC-GPR by" value={fmtDay(r.due)} note="30 days from the issue of the shares." />
            <div className="mt-6 border-t border-line pt-6">
              {r.fee === null ? (
                <Big label="Late submission fee" value="Not available" note="More than three years late. The delay has to be compounded with the RBI instead." />
              ) : (
                <Big
                  label="Estimated late submission fee"
                  value={fmtInr(r.fee)}
                  note={r.daysLate ? `${days(r.daysLate)} late. ₹7,500 plus 0.025% of the amount for each year of delay, rounded up to the next ₹100.` : "Filed on time, so there is no late fee."}
                />
              )}
            </div>
            <p className="mt-6 text-[14px] leading-relaxed text-fg-secondary">This is an estimate. Your bank or the RBI tells you the final amount.</p>
          </>
        ) : (
          <Missing />
        )
      }
    />
  );
}

export function LateFeeCalculator() {
  const [form, setForm] = useState<FeeForm>("AOC-4");
  const [year, setYear] = useState("other");
  const [due, setDue] = useState("2025-10-29");
  const [filed, setFiled] = useState("2026-01-31");
  const [slab, setSlab] = useState("1");
  const [repeat, setRepeat] = useState(false);
  const annual = isAnnualForm(form);
  const r = estimateMcaFee({ form, due, filed, capital: CAPITAL_SLABS[Number(slab)]!.sample, extendedYear: annual && year === "ext", repeat });

  function chooseYear(v: string) {
    setYear(v);
    if (v === "ext") setDue(form === "AOC-4" ? "2026-10-29" : "2026-11-29");
  }
  function chooseForm(v: string) {
    setForm(v as FeeForm);
    if (isAnnualForm(v as FeeForm) && year === "ext") setDue(v === "AOC-4" ? "2026-10-29" : "2026-11-29");
  }

  return (
    <Panel
      inputs={
        <>
          <SelectField label="Form" value={form} onChange={chooseForm} options={FEE_FORMS.map((f) => ({ value: f.id, label: f.label }))} />
          {annual && (
            <SelectField
              label="Financial year"
              value={year}
              onChange={chooseYear}
              options={[
                { value: "ext", label: `${EXTENSION.fy}, date extended by the MCA` },
                { value: "other", label: "Any other year" },
              ]}
            />
          )}
          <DateField label="Original due date" value={due} onChange={setDue} />
          <DateField label="Date you file, or plan to file" value={filed} onChange={setFiled} />
          <SelectField label="Authorised share capital" value={slab} onChange={setSlab} options={CAPITAL_SLABS.map((s, i) => ({ value: String(i), label: s.label }))} />
          {form === "PAS-3" && (
            <label className="flex items-start gap-3 py-2 text-[14.5px] leading-relaxed text-fg">
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
              We have already filed PAS-3 late twice or more within 365 days
            </label>
          )}
        </>
      }
      result={
        r ? (
          <>
            <Big label="Estimated total to pay the MCA" value={fmtInr(r.total)} note={r.why} />
            <Lines
              rows={[
                ["Days after the due date", r.daysLate.toLocaleString("en-IN")],
                ["Normal filing fee", fmtInr(r.normal)],
                ["Additional fee for filing late", fmtInr(r.additional)],
              ]}
            />
            <p className="mt-6 text-[14px] leading-relaxed text-fg-secondary">
              This is an estimate. The MCA portal works out the final fee when you upload the form. Penalties, if the Registrar orders one, are separate.
            </p>
          </>
        ) : (
          <Missing />
        )
      }
    />
  );
}
