import { readJson } from "@/lib/access/http";
import { z } from "zod";
import { requirePermission } from "@/lib/files/access";
import { errorResponse, getStartupById, json } from "@/lib/files/http";
import { FILE_CATEGORIES } from "@/lib/files/policy";
import { deleteFile, getFile, publicVersion, updateFile } from "@/lib/files/vault";

export const dynamic = "force-dynamic";

async function load(req: Request, id: string, perm: "documents:read" | "documents:write" | "documents:delete") {
  const found = await getFile(id);
  if (!found) return { ok: false, response: json({ error: "File not found." }, 404) } as const;
  const startup = await getStartupById(found.file.startupId);
  if (!startup) return { ok: false, response: json({ error: "File not found." }, 404) } as const;
  const auth = await requirePermission(req, perm, { startupId: startup.id, startupSlug: startup.slug, firmId: startup.firmId });
  if (!auth.ok) return { ok: false, response: auth.response } as const;
  // Deleted files are only visible to people who can manage files.
  if (found.file.deletedAt && perm === "documents:read") {
    const manage = await requirePermission(req, "documents:write", { startupId: startup.id, firmId: startup.firmId });
    if (!manage.ok) return { ok: false, response: json({ error: "File not found." }, 404) } as const;
  }
  return { ok: true, found, startup, auth: auth.ctx } as const;
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const r = await load(req, (await ctx.params).id, "documents:read");
    if (!r.ok) return r.response;
    return json({ file: r.found.summary, versions: r.found.versions.filter((v) => !v.purgedAt).map(publicVersion) });
  } catch (err) {
    return errorResponse(err, "Could not load the file.");
  }
}

const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    category: z.enum(FILE_CATEGORIES).optional(),
    description: z.string().max(500).nullable().optional(),
    legalHold: z.boolean().optional(),
    restore: z.literal(true).optional(),
  })
  .strict();

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = patchSchema.safeParse(read.body);
    if (!body.success) return json({ error: "Invalid changes.", details: body.error.flatten().fieldErrors }, 400);
    const needsAdmin = body.data.legalHold !== undefined || body.data.restore;
    const r = await load(req, (await ctx.params).id, needsAdmin ? "documents:delete" : "documents:write");
    if (!r.ok) return r.response;
    const file = await updateFile(r.found.file, body.data, { userId: r.auth.userId, actor: r.auth.actor }, r.startup.slug);
    return json({ file });
  } catch (err) {
    return errorResponse(err, "Could not update the file.");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const r = await load(req, (await ctx.params).id, "documents:delete");
    if (!r.ok) return r.response;
    await deleteFile(r.found.file, { userId: r.auth.userId, actor: r.auth.actor }, r.startup.slug);
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err, "Could not delete the file.");
  }
}
