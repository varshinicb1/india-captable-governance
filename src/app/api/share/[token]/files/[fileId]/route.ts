import { getLinkByToken, linkState } from "@/lib/queries";
import { errorResponse, json } from "@/lib/files/http";
import { downloadHeaders, getFile, readVersion, recordDownload } from "@/lib/files/vault";

export const dynamic = "force-dynamic";

/** Downloads a vault file through an active data-room share link covering the whole room. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string; fileId: string }> }) {
  try {
    const { token, fileId } = await ctx.params;
    const data = await getLinkByToken(token);
    if (!data || linkState(data.link) !== "active") return json({ error: "This link is no longer active." }, 403);
    if (data.link.documentId) return json({ error: "This link does not include files." }, 403);

    const found = await getFile(fileId);
    if (!found || found.file.deletedAt || found.file.startupId !== data.startup.id) return json({ error: "File not found." }, 404);
    const version = found.versions[0];
    if (!version) return json({ error: "File not found." }, 404);

    const bytes = await readVersion(found.file, version);
    await recordDownload({
      file: found.file,
      version,
      startupSlug: data.startup.slug,
      actor: `share-link:${data.link.recipientLabel}`,
      via: "share_link",
      detail: { linkId: data.link.id, role: data.link.role },
    });
    return new Response(Buffer.from(bytes), { headers: downloadHeaders(found.file.name, version.mimeType, bytes.length) });
  } catch (err) {
    return errorResponse(err, "Download failed.");
  }
}
