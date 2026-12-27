import { createContext } from "react";

/** What to say when a form can't be sent, and at which field. The form itself is checked-form.tsx. */

/** Each field's message, by the field's name. */
export const FieldErrors = createContext<Record<string, string>>({});

/** A route's answer when it turns a form down (lib/access/http.ts). `details` names the fields. */
export interface Refusal {
  error?: string;
  details?: Record<string, string[] | undefined>;
}

/** The part of an input, select or textarea that its message depends on. */
export interface Checked {
  validity: ValidityState;
  type: string;
  tagName: string;
  min?: string;
  max?: string;
  step?: string;
  minLength?: number;
}

export function problemWith(c: Checked): string | null {
  const v = c.validity;
  if (v.valid) return null;
  if (v.valueMissing) return c.tagName === "SELECT" ? "Choose one." : c.type === "date" ? "Choose a date." : "Fill this in.";
  if (v.typeMismatch) return c.type === "email" ? "Enter a full email address, like name@company.in." : "Check this. It isn't complete.";
  if (v.badInput) return c.type === "number" ? "Enter a number." : "Enter a real date.";
  if (v.rangeUnderflow) return `Enter ${c.min} or more.`;
  if (v.rangeOverflow) return `Enter ${c.max} or less.`;
  if (v.stepMismatch) return !c.step || c.step === "1" ? "Enter a whole number." : `Enter a multiple of ${c.step}.`;
  if (v.tooShort) return `Enter at least ${c.minLength} characters.`;
  return "Check this.";
}

/** Splits a refusal into what belongs at a field on this form and what is said at its end. */
export function placeErrors({ error, details = {} }: Refusal, names: string[]): { fields: Record<string, string>; form: string | null } {
  const fields: Record<string, string> = {};
  let form: string | null = null;
  for (const [name, messages] of Object.entries(details)) {
    if (!messages?.[0]) continue;
    if (names.includes(name)) fields[name] = messages[0];
    else form ??= messages[0];
  }
  if (!form && Object.keys(fields).length === 0) form = error || "That didn't go through. Try again.";
  return { fields, form };
}
