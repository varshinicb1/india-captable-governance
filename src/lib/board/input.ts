import { EMAIL_RE } from "@/lib/esign/input";
import type { BoardCommittee, BoardDirector } from "./store";

export function cleanText(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function cleanDate(v: unknown): string | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

export function parseDirector(b: Record<string, unknown>): Omit<BoardDirector, "id"> | string {
  const name = cleanText(b.name, 120);
  const email = cleanText(b.email, 254).toLowerCase();
  const din = cleanText(b.din, 8).replace(/\D/g, "");
  if (name.length < 2) return "Enter the director's name.";
  if (email && !EMAIL_RE.test(email)) return "Enter a valid email, or leave it blank.";
  if (din && din.length !== 8) return "A DIN has 8 digits.";
  return {
    name,
    email,
    din,
    designation: cleanText(b.designation, 60) || "Director",
    independent: b.independent === true,
    active: b.active !== false,
  };
}

const KINDS: BoardCommittee["kind"][] = ["audit", "nrc", "csr", "stakeholders", "other"];

export function parseCommittee(b: Record<string, unknown>): Omit<BoardCommittee, "id"> | string {
  const name = cleanText(b.name, 120);
  if (name.length < 2) return "Name the committee.";
  const members = Array.isArray(b.members) ? (b.members as unknown[]).map((m) => cleanText(m, 120)).filter(Boolean).slice(0, 30) : [];
  return {
    name,
    kind: KINDS.includes(b.kind as BoardCommittee["kind"]) ? (b.kind as BoardCommittee["kind"]) : "other",
    chair: cleanText(b.chair, 120),
    members,
    terms: cleanText(b.terms, 4000),
  };
}
