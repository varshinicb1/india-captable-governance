import { getStartupBySlug } from "@/lib/queries";
import { requirePermission } from "@/lib/files/access";
import { errorResponse, json } from "@/lib/files/http";
import { maxUploadBytes } from "@/lib/files/policy";
import { isFileCategory, listFiles, maybePurgeExpiredFiles, uploadFile } from "@/lib/files/vault";
import { checkRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return json({ error: "Company not found." }, 404);
    const auth = await requirePermission(req, "documents:read", { startupId: startup.id, startupSlug: startup.slug, firmId: startup.firmId });
    if (!auth.ok) return auth.response;

    const deleted = new URL(req.url).searchParams.get("deleted") === "1";
    if (deleted) {
      const canSeeDeleted = await requirePermission(req, "documents:write", { startupId: startup.id, firmId: startup.firmId });
      if (!canSeeDeleted.ok) return canSeeDeleted.response;
    }
    maybePurgeExpiredFiles();
    const scope = { startupId: startup.id, startupSlug: startup.slug, firmId: startup.firmId };
    const [canWrite, canDelete] = await Promise.all([
      requirePermission(req, "documents:write", scope),
      requirePermission(req, "documents:delete", scope),
    ]);
    return json({
      files: await listFiles(startup.id, { deleted }),
      maxUploadBytes: maxUploadBytes(),
      permissions: { write: canWrite.ok, delete: canDelete.ok },
    });
  } catch (err) {
    return errorResponse(err, "Could not load files.");
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return json({ error: "Company not found." }, 404);
    const auth = await requirePermission(req, "documents:write", { startupId: startup.id, startupSlug: startup.slug, firmId: startup.firmId });
    if (!auth.ok) return auth.response;

    const rl = checkRateLimit(`upload:${auth.ctx.userId}`, { limit: Number(process.env.RATE_LIMIT_UPLOADS_PER_MIN ?? 20), windowMs: 60_000 });
    if (!rl.allowed) {
      return Response.json({ error: "Too many uploads. Wait a minute and try again." }, { status: 429, headers: rateLimitHeaders(rl) });
    }

    const limit = maxUploadBytes();
    const declared = Number(req.headers.get("content-length"));
    if (!Number.isFinite(declared) || declared <= 0) return json({ error: "Upload size is missing." }, 411);
    if (declared > limit + 64 * 1024) {
      return json({ error: `The file is larger than the ${Math.round(limit / 1024 / 1024)} MB limit.` }, 413);
    }
    if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      return json({ error: "Send the file as multipart/form-data." }, 415);
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose a file to upload." }, 400);
    const category = form.get("category");
    const fileId = form.get("fileId");
    const description = form.get("description");
    if (!fileId && !isFileCategory(category)) return json({ error: "Choose a category for the file." }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await uploadFile({
      startup: { id: startup.id, slug: startup.slug, name: startup.name },
      filename: file.name,
      bytes,
      category: isFileCategory(category) ? category : "other",
      description: typeof description === "string" ? description : null,
      fileId: typeof fileId === "string" && fileId ? fileId : null,
      by: { userId: auth.ctx.userId, actor: auth.ctx.actor },
    });
    publishGovernanceEvent({
      type: "audit.appended",
      startupSlug: startup.slug,
      summary: `File uploaded to ${startup.name}`,
      actor: auth.ctx.name,
    });
    return json(result, 201);
  } catch (err) {
    return errorResponse(err, "Upload failed.");
  }
}
