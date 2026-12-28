import { readJson } from "@/lib/access/http";
import { z } from "zod";
import { requirePermission } from "@/lib/files/access";
import { errorResponse, getStartupById, json } from "@/lib/files/http";
import { DEFAULT_SIGNED_URL_TTL_SEC, MAX_SIGNED_URL_TTL_SEC, signFileClaim } from "@/lib/files/signed-url";
import { getFile, pickVersion } from "@/lib/files/vault";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  version: z.union([z.string().max(64), z.number().int().positive()]).optional(),
  ttlMinutes: z.number().int().min(1).max(MAX_SIGNED_URL_TTL_SEC / 60).optional(),
});

/** Issues a short-lived signed download link for one version of a file. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = bodySchema.safeParse(read.body);
    if (!body.success) return json({ error: "Invalid link request." }, 400);
    const found = await getFile((await ctx.params).id);
    if (!found || found.file.deletedAt) return json({ error: "File not found." }, 404);
    const startup = await getStartupById(found.file.startupId);
    if (!startup) return json({ error: "File not found." }, 404);
    const auth = await requirePermission(req, "documents:write", { startupId: startup.id, startupSlug: startup.slug, firmId: startup.firmId });
    if (!auth.ok) return auth.response;

    const version = pickVersion(found.versions, body.data.version !== undefined ? String(body.data.version) : null);
    if (!version) return json({ error: "Version not found." }, 404);
    const ttlSec = body.data.ttlMinutes ? body.data.ttlMinutes * 60 : DEFAULT_SIGNED_URL_TTL_SEC;
    const token = signFileClaim({ fileId: found.file.id, versionId: version.id, issuedBy: auth.ctx.userId }, ttlSec);
    const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString();

    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: auth.ctx.actor,
      action: "file.link_issued",
      resourceType: "file",
      resourceId: found.file.id,
      summary: `Issued a ${Math.round(ttlSec / 60)}-minute download link for "${found.file.name}" version ${version.version}`,
      metadata: { version: version.version, expiresAt },
      silentRealtime: true,
    });

    return json({ url: `/api/files/signed?t=${encodeURIComponent(token)}`, expiresAt }, 201);
  } catch (err) {
    return errorResponse(err, "Could not create the link.");
  }
}
