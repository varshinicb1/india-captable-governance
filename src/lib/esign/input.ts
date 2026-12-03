import { RULE_DECISIONS, type ApprovalRule } from "./core";
import type { NewSigner } from "./store";

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export function parseSigners(raw: unknown, rule: ApprovalRule): NewSigner[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "Add at least one signer.";
  if (raw.length > 60) return "At most 60 signers per document.";
  const out: NewSigner[] = [];
  const seen = new Set<string>();
  for (const s of raw as Array<Record<string, unknown>>) {
    const name = typeof s?.name === "string" ? s.name.trim().slice(0, 120) : "";
    const email = typeof s?.email === "string" ? s.email.trim().toLowerCase().slice(0, 254) : "";
    if (name.length < 2) return "Every signer needs a name.";
    if (!EMAIL_RE.test(email)) return `"${email || name}" is not a valid email.`;
    if (seen.has(email)) return `${email} is listed twice.`;
    seen.add(email);
    const weight = rule === "ordinary" || rule === "special" || rule === "consent_95" ? Number(s.weight) : 1;
    if (!Number.isFinite(weight) || weight <= 0 || weight > 1e12) return `Enter the votes (shares) for ${name}.`;
    out.push({ name, email, role: typeof s.role === "string" ? s.role.trim().slice(0, 60) || "Director" : "Director", weight, interested: rule === "sec175" && s.interested === true });
  }
  return out;
}

export function parseEnvelopeInput(body: Record<string, unknown>) {
  const rule = body.rule as ApprovalRule;
  if (!(rule in RULE_DECISIONS)) return "Choose how the document is approved.";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  const text = typeof body.body === "string" ? body.body.replace(/\r\n?/g, "\n").slice(0, 60_000) : "";
  if (title.length < 3) return "Give the document a title.";
  if (text.trim().length < 10) return "Add the text people are signing.";
  const signers = parseSigners(body.signers, rule);
  if (typeof signers === "string") return signers;
  const dueDays = Math.min(60, Math.max(1, Number(body.dueDays) || (rule === "sec175" ? 7 : 14)));
  return { rule, title, body: text, signers, dueAt: new Date(Date.now() + dueDays * 86_400_000).toISOString() };
}

