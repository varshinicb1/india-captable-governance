import { notFound } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getBooksAccess, passPerson } from "./access";

/** A Books page: 404 while books are switched off, or when this person's role gets no pass for the company. */
export async function requirePageBooks(slug: string, path: string) {
  const ctx = await requirePageStartupAccess(slug, "company:read", path);
  const access = await getBooksAccess(ctx.userId, ctx.startup!.id);
  if (!access) notFound();
  return { ctx, access, person: passPerson(ctx) };
}
