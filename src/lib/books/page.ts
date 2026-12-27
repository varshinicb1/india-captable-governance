import { notFound } from "next/navigation";
import type { AccessContext } from "@/lib/access/guard";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { requirePageStartupAccess } from "@/lib/access/server";
import { opsCompanyForStartup } from "@/lib/ops/company-link";
import { getBooksAccess, passPerson } from "./access";

/** A Books page: 404 while books are switched off, or when this person's role gets no pass for the company. */
export async function requirePageBooks(slug: string, path: string) {
  const ctx = await requirePageStartupAccess(slug, "company:read", path);
  const access = await getBooksAccess(ctx.userId, ctx.startup!.id);
  if (!access) notFound();
  return { ctx, access, person: passPerson(ctx) };
}

/** This company's Deadlines page, where its dates live. Null when this person can't open it, so the dates show in Books. */
export async function deadlinesHref(ctx: AccessContext): Promise<string | null> {
  const startup = ctx.startup!;
  const opsId = await opsCompanyForStartup(startup.firmId, startup.id);
  return opsId && (await listOpsCompanyIdsForUser(ctx)).has(opsId) ? `/calendar?company=${encodeURIComponent(opsId)}` : null;
}
