"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FieldErrors, placeErrors, problemWith, type Refusal } from "./field-errors";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const CONTROL = "input:not([type=hidden]), select, textarea";
const OFF = "That didn't go through. Check your connection and try again.";

/**
 * A form that says what is wrong at the field, in red, and goes to the first one. `onSend` answers with the route's
 * refusal, if there was one. Its `details` land on the <Field name="…"> of the same name; the rest is said at the end.
 */
export function CheckedForm({ onSend, className, children }: { onSend: () => Promise<Refusal | void>; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  /** Go to the first wrong field after a try to send, not while the person is typing. */
  const jump = useRef(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<string | null>(null);

  const fields = () => [...(ref.current?.querySelectorAll<HTMLElement>("[data-field]") ?? [])];

  // The controls sit inside each field, so they are marked here rather than by every form.
  useEffect(() => {
    let first: Control | null = null;
    for (const field of fields()) {
      const control = field.querySelector<Control>(CONTROL);
      if (!control) continue;
      const wrong = Boolean(errors[field.dataset.field!]);
      if (wrong) {
        control.setAttribute("aria-invalid", "true");
        control.setAttribute("aria-describedby", `${field.id}-error`);
        first ??= control;
      } else {
        control.removeAttribute("aria-invalid");
        control.removeAttribute("aria-describedby");
      }
    }
    if (first && jump.current) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: "center" });
    }
    jump.current = false;
  }, [errors]);

  useEffect(() => {
    if (ending) ref.current?.querySelector("[data-form-error]")?.scrollIntoView({ block: "nearest" });
  }, [ending]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const wrong: Record<string, string> = {};
    for (const field of fields()) {
      const control = field.querySelector<Control>(CONTROL);
      const problem = control && !control.disabled ? problemWith(control as Control & { min?: string }) : null;
      if (problem) wrong[field.dataset.field!] = problem;
    }
    jump.current = true;
    setErrors(wrong);
    setEnding(null);
    if (Object.keys(wrong).length > 0) return;
    const refused = await onSend().catch(() => ({ error: OFF }));
    if (!refused) return;
    const placed = placeErrors(refused, fields().map((f) => f.dataset.field!));
    jump.current = true;
    setErrors(placed.fields);
    setEnding(placed.form);
  };

  const edited = (e: FormEvent) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>("[data-field]")?.dataset.field;
    if (name && errors[name]) setErrors(({ [name]: _fixed, ...rest }) => rest);
  };

  return (
    <form ref={ref} noValidate onSubmit={submit} onInput={edited} className={className}>
      <FieldErrors.Provider value={errors}>{children}</FieldErrors.Provider>
      {ending && <p data-form-error role="alert" className="col-span-full text-[14px] font-medium text-late">{ending}</p>}
    </form>
  );
}
