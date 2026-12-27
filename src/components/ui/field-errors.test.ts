import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FieldErrors, placeErrors, problemWith, type Checked } from "./field-errors";
import { Field, Input } from "./primitives";

const EmailField = () => Field({ label: "Email", name: "email", children: createElement(Input, {}) });
const box = (failed: string, over: Partial<Checked> = {}): Checked => ({ validity: { valid: failed === "", [failed]: true } as unknown as ValidityState, type: "text", tagName: "INPUT", ...over });

describe("what a field's message says", () => {
  it("is nothing when the field is fine", () => expect(problemWith(box(""))).toBeNull());
  it("says what to do, in plain words", () => {
    expect(problemWith(box("valueMissing"))).toBe("Fill this in.");
    expect(problemWith(box("valueMissing", { tagName: "SELECT" }))).toBe("Choose one.");
    expect(problemWith(box("valueMissing", { type: "date" }))).toBe("Choose a date.");
    expect(problemWith(box("typeMismatch", { type: "email" }))).toBe("Enter a full email address, like name@company.in.");
    expect(problemWith(box("badInput", { type: "number" }))).toBe("Enter a number.");
    expect(problemWith(box("badInput", { type: "date" }))).toBe("Enter a real date.");
    expect(problemWith(box("rangeUnderflow", { type: "number", min: "0" }))).toBe("Enter 0 or more.");
    expect(problemWith(box("rangeOverflow", { type: "number", max: "240" }))).toBe("Enter 240 or less.");
    expect(problemWith(box("stepMismatch", { type: "number", step: "1" }))).toBe("Enter a whole number.");
    expect(problemWith(box("tooShort", { minLength: 3 }))).toBe("Enter at least 3 characters.");
  });
});

describe("placing a refusal", () => {
  const details = { email: ["Enter a valid email address."], other: ["Something else."] };
  it("puts each reason at its field and the rest at the end of the form", () => {
    expect(placeErrors({ error: "x", details }, ["email", "fullName"])).toEqual({ fields: { email: "Enter a valid email address." }, form: "Something else." });
  });
  it("puts a refusal that names no field at the end of the form", () => {
    expect(placeErrors({ error: "Too late." }, ["email"])).toEqual({ fields: {}, form: "Too late." });
  });
  it("never leaves a refusal without words", () => {
    expect(placeErrors({}, []).form).toBe("That didn't go through. Try again.");
  });
});

describe("a field with an error", () => {
  const field = (errors: Record<string, string>) =>
    renderToStaticMarkup(createElement(FieldErrors.Provider, { value: errors }, createElement(EmailField)));
  it("shows it in red, right there", () => {
    expect(field({ email: "Enter a valid email address." })).toMatch(/text-late[^>]*>Enter a valid email address\./);
  });
  it("shows nothing otherwise", () => expect(field({ pan: "Check the PAN." })).not.toContain("text-late"));
});
