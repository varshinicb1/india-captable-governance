import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { noStore, requireInvestor } from "@/lib/investor/guard";
import { isFileShared } from "@/lib/investor/store";
import { UUID_RE } from "@/lib/dataroom/share-access";
import { downloadHeaders, getFile, readVersion, recordDownload } from "@/lib/files/vault";

export const dynamic = "force-dynamic";

/** Downloads a file the company shared with its investors (MIS reports, documents). Anything else is a 404. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string; fileId: string }> }) {
  try {
    const { slug, fileId } = await ctx.params;
    const g = await requireInvestor(req, slug);
    if (!g.ok) return g.response;
    const notFound = () => NextResponse.json({ error: "File not found." }, { status: 404, headers: noStore });
    if (!UUID_RE.test(fileId)) return notFound();
    const startup = g.ctx.link.startup;
    if (!(await isFileShared(startup.id, fileId))) return notFound();
    const found = await getFile(fileId);
    if (!found || found.file.deletedAt || found.file.startupId !== startup.id) return notFound();
    const version = found.versions[0];
    if (!version) return notFound();
    const bytes = await readVersion(found.file, version);
    await recordDownload({
      file: found.file,
      version,
      startupSlug: startup.slug,
      actor: `${g.ctx.user.name} (investor)`,
      via: "investor_view",
      detail: { holder: g.ctx.link.holder, userId: g.ctx.user.id, account: g.ctx.user.email },
    });
    return new Response(Buffer.from(bytes), { headers: downloadHeaders(found.file.name, version.mimeType, bytes.length) });
  } catch (err) {
    return serverError(err, "Investor file download");
  }
}
