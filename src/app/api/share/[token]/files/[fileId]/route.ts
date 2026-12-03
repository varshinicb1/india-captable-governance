import { errorResponse, json } from "@/lib/files/http";
import { downloadHeaders, getFile, readVersion, recordDownload } from "@/lib/files/vault";
import { activeShare, isInlineViewable, UUID_RE } from "@/lib/dataroom/share-access";
import { getAllowDownload, recordFileEvent } from "@/lib/dataroom/store";

export const dynamic = "force-dynamic";

/**
 * Serves a vault file through an active data-room share link covering the whole room.
 * `?view=1` shows it in the browser (PDF, image, text only); otherwise it downloads, which the
 * company can switch off per link. Both are logged against the link for viewer analytics.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string; fileId: string }> }) {
  try {
    const { token, fileId } = await ctx.params;
    const data = await activeShare(token);
    if (!data) return json({ error: "This link is no longer active." }, 403);
    if (data.link.documentId) return json({ error: "This link does not include files." }, 403);
    if (!UUID_RE.test(fileId)) return json({ error: "File not found." }, 404);

    const found = await getFile(fileId);
    if (!found || found.file.deletedAt || found.file.startupId !== data.startup.id) return json({ error: "File not found." }, 404);
    const version = found.versions[0];
    if (!version) return json({ error: "File not found." }, 404);

    const view = new URL(req.url).searchParams.get("view") === "1";
    const allowDownload = await getAllowDownload(data.link.id);
    if (view && !isInlineViewable(version.mimeType)) {
      return json({ error: "This file type can't be previewed in the browser." }, 415);
    }
    if (!view && !allowDownload) return json({ error: "Downloads are turned off for this link. You can view the file instead." }, 403);

    const bytes = await readVersion(found.file, version);
    await recordFileEvent({ linkId: data.link.id, startupId: data.startup.id, fileId, fileName: found.file.name, kind: view ? "view" : "download" }).catch(() => {});
    await recordDownload({
      file: found.file,
      version,
      startupSlug: data.startup.slug,
      actor: `share-link:${data.link.recipientLabel}`,
      via: "share_link",
      detail: { linkId: data.link.id, role: data.link.role, mode: view ? "view" : "download" },
    });

    const headers = downloadHeaders(found.file.name, version.mimeType, bytes.length);
    if (view) {
      headers["Content-Disposition"] = "inline";
      // Chrome will not render a PDF under a sandbox policy; PDF and image viewers run no page script.
      headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'none'";
    }
    return new Response(Buffer.from(bytes), { headers });
  } catch (err) {
    return errorResponse(err, "Download failed.");
  }
}
