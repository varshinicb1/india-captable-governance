import type { TodayItem } from "./actions";

export interface TodayVerdict {
  tone: "ok" | "due" | "late";
  title: string;
  line: string;
}

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"}`;

/** The first line on Today. It says all is well only when everything that could be late has been looked at. */
export function todayVerdict({ firstName, items, gstNote }: { firstName: string; items: Pick<TodayItem, "tone" | "when">[]; gstNote: string | null }): TodayVerdict {
  const late = items.filter((i) => i.tone === "late" && i.when !== "Due today").length;
  const today = items.filter((i) => i.when === "Due today").length;
  if (late > 0) return { tone: "late", title: `${things(late)} ${late === 1 ? "is" : "are"} late`, line: "Start with the first one below." };
  if (today > 0) return { tone: "due", title: `${things(today)} ${today === 1 ? "is" : "are"} due today`, line: "Start with the first one below." };
  if (gstNote) return { tone: "due", title: `Hello, ${firstName}`, line: items.length > 0 ? `${things(items.length)} coming up, besides GST.` : "Nothing else needs you today." };
  if (items.length === 0) return { tone: "ok", title: `All clear, ${firstName}`, line: "Nothing needs you today." };
  return { tone: "due", title: `You're on track, ${firstName}`, line: `${things(items.length)} coming up. Nothing is late.` };
}
