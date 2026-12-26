import { z } from "zod";
import { BOOKS_PAGES, mayChange } from "./names";

/** A filled-in change, as the browser sends it. MyCA checks the details; here only the name and the size are. */
const fields = {
  page: z.enum(BOOKS_PAGES),
  name: z.string().max(60),
  args: z.record(z.string(), z.unknown()).refine((a) => JSON.stringify(a).length <= 50_000, { message: "That's too much for one entry. Split it into smaller ones." }),
};
const allowed = { message: "This page can't make that change.", path: ["name"] };

export const changeSchema = z.object(fields).refine((c) => mayChange(c.page, c.name), allowed);
export const draftSchema = z
  .object({ ...fields, note: z.string().trim().max(500, { message: "Keep the note under 500 characters." }).optional(), key: z.uuid() })
  .refine((c) => mayChange(c.page, c.name), allowed);
export const confirmSchema = z.object({ seal: z.string().min(1).max(8_000) });
