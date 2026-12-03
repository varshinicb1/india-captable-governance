import { requirePermission } from "@/lib/files/access";
import { errorResponse, getStartupById, json } from "@/lib/files/http";
import { downloadHeaders, getFile, pickVersion, readVersion, recordDownload } from "@/lib/files/vault";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const found = await getFile((await ctx.params).id);
    if (!found) return json({ error: "File not found." }, 404);
    const startup = await getStartupById(found.file.startupId);
    if (!startup) return json({ error: "File not found." }, 404);
    const auth = await requirePermission(req, found.file.deletedAt ? "documents:write" : "documents:read", {
      startupId: startup.id,
      startupSlug: startup.slug,
      firmId: startup.firmId,
    });
    if (!auth.ok) return auth.response;

    const version = pickVersion(found.versions, new URL(req.url).searchParams.get("version"));
    if (!version) return json({ error: "Version not found." }, 404);
    const bytes = await readVersion(found.file, version);
    await recordDownload({ file: found.file, version, startupSlug: startup.slug, actor: auth.ctx.actor, via: "workspace" });
    return new Response(Buffer.from(bytes), { headers: downloadHeaders(found.file.name, version.mimeType, bytes.length) });
  } catch (err) {
    return errorResponse(err, "Download failed.");
  }
}
