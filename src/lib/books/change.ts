import { z } from "zod";
import { BOOKS_PAGES, mayChange } from "./names";

/** What a change looks like between the browser and our server. MyCA checks the details; here only names and sizes are. */

export interface ReadyPreview {
  state: "ready";
  /** MyCA's own sentence for what it will post. */
  summary: string;
  effects: string[];
  figures: Record<string, number>;
  seal: string;
}
export type Preview = ReadyPreview | { state: "blocked"; reasons: string[] };
/** How a draft ended, when MyCA says. */
export type DraftState = "posted" | "dropped" | null;
export type Confirmed =
  | { state: "posted"; text: string }
  | { state: "blocked"; reasons: string[] }
  | { state: "expired" }
  | { state: "changed"; preview: ReadyPreview }
  | { state: "finished"; how: DraftState };

export interface DraftDetails {
  id: string;
  name: string;
  summary: string;
  preparedBy: string;
  byAgent: boolean;
  sources: string[];
  note: string;
  createdAt: string;
}
export type Checked = (Preview & { draft: DraftDetails }) | { state: "finished"; how: DraftState; draft?: DraftDetails } | { state: "elsewhere"; draft: DraftDetails };

const fields = {
  page: z.enum(BOOKS_PAGES),
  name: z.string().max(60),
  args: z.record(z.string(), z.unknown()).refine((a) => JSON.stringify(a).length <= 50_000, { message: "That's too much for one entry. Split it into smaller ones." }),
};
const allowed = { message: "This page can't make that change.", path: ["name"] };

export const changeSchema = z.object(fields).refine((c) => mayChange(c.page, c.name), allowed);
export const draftSchema = z
  .object({
    ...fields,
    note: z.string().trim().max(500, { message: "Keep the note under 500 characters." }).optional(),
    key: z.uuid(),
    sources: z.array(z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), label: z.string().trim().min(1).max(160) })).max(5).optional(),
  })
  .refine((c) => mayChange(c.page, c.name), allowed);
export const confirmSchema = z.object({ seal: z.string().min(1).max(8_000) });
export const dropSchema = z.object({ reason: z.string().trim().min(1, { message: "Say why you are dropping it." }).max(300, { message: "Keep the reason under 300 characters." }) });

export const UPLOAD_MOST = 1_000_000;
export const uploadSchema = z.object({
  name: z.string().trim().min(1).max(160),
  content: z
    .string()
    .min(1, { message: "That file is empty." })
    .max(UPLOAD_MOST, { message: "That file is over 1 MB. Split it into shorter periods." })
    // MyCA's upload takes the text of a file, so a PDF or a photo would arrive as rubbish.
    .refine((c) => !/[\u0000\uFFFD]/.test(c), { message: "That file isn't text. Use a CSV or text file. PDFs and photos can't be added here yet." }),
});
