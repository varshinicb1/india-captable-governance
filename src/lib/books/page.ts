import { z } from "zod";
import { notFound } from "next/navigation";
import type { AccessContext } from "@/lib/access/guard";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { requirePageStartupAccess } from "@/lib/access/server";
import { opsCompanyForStartup } from "@/lib/ops/company-link";
import { getBooksAccess, passPerson } from "./access";
import type { BooksResult } from "./client";

/** A Books page: 404 while books are switched off, or when this person's role gets no pass for the company. */
export async function requirePageBooks(slug: string, path: string) {
  const ctx = await requirePageStartupAccess(slug, "company:read", path);
  const access = await getBooksAccess(ctx.userId, ctx.startup!.id);
  if (!access) notFound();
  return { ctx, access, person: passPerson(ctx) };
}

export type Query = Record<string, string | string[] | undefined>;

/** One value from the address, not endless. */
export const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v !== "" && v.length <= 300 ? v : undefined);

/** A real date from the address, or nothing. */
export function dateOf(v: string | string[] | undefined): string | undefined {
  const text = one(v);
  return text && z.iso.date().safeParse(text).success ? text : undefined;
}

/** The open part of a page: the one in the address, or the first. */
export const partOf = <K extends string>(parts: ReadonlyArray<{ key: K }>, show: string | string[] | undefined): K => (parts.find((p) => p.key === show) ?? parts[0]!).key;

/** Turns MyCA's answer into something else, and leaves a failure as it is. */
export async function map<T, U>(answer: BooksResult<T> | Promise<BooksResult<T>>, to: (data: T) => U): Promise<BooksResult<U>> {
  const r = await answer;
  return r.ok ? { ok: true, data: to(r.data) } : r;
}

/** This company's Deadlines page, where its dates live. Null when this person can't open it, so the dates show in Books. */
export async function deadlinesHref(ctx: AccessContext): Promise<string | null> {
  const startup = ctx.startup!;
  const opsId = await opsCompanyForStartup(startup.firmId, startup.id);
  return opsId && (await listOpsCompanyIdsForUser(ctx)).has(opsId) ? `/calendar?company=${encodeURIComponent(opsId)}` : null;
}
