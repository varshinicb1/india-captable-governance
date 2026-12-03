import { errorResponse, getStartupById, json } from "@/lib/files/http";
import { verifyFileClaim } from "@/lib/files/signed-url";
import { downloadHeaders, getFile, readVersion, recordDownload } from "@/lib/files/vault";

export const dynamic = "force-dynamic";

/** Downloads a file through a signed link. No session needed; the signature is the credential. */
export async function GET(req: Request) {
  try {
    const claim = verifyFileClaim(new URL(req.url).searchParams.get("t"));
    if (!claim) return json({ error: "This download link is invalid or has expired." }, 403);
    const found = await getFile(claim.fileId);
    if (!found || found.file.deletedAt) return json({ error: "This file is no longer available." }, 404);
    const version = found.versions.find((v) => v.id === claim.versionId);
    if (!version) return json({ error: "This file is no longer available." }, 404);
    const startup = await getStartupById(found.file.startupId);
    const bytes = await readVersion(found.file, version);
    await recordDownload({
      file: found.file,
      version,
      startupSlug: startup?.slug,
      actor: `signed-link:${claim.issuedBy}`,
      via: "signed_link",
      detail: { linkExpiresAt: new Date(claim.exp * 1000).toISOString() },
    });
    return new Response(Buffer.from(bytes), { headers: downloadHeaders(found.file.name, version.mimeType, bytes.length) });
  } catch (err) {
    return errorResponse(err, "Download failed.");
  }
}
