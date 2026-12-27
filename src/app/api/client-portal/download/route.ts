import { requirePermission } from "@/lib/access/guard";
import { getPortalSession } from "@/lib/client-portal/auth";
import { portalDownloadHeaders, readPortalFile, verifyDownload } from "@/lib/client-portal/files";
import { auditPortal, json, portalErrorResponse, portalGuest } from "@/lib/client-portal/http";
import type { AuditActor, AuditGuest } from "@/lib/audit/trail";
import { getClientById, logAccess, staffMayOpenPortal } from "@/lib/client-portal/store";

export const dynamic = "force-dynamic";

/**
 * Serves one portal file for a signed link that is at most 5 minutes old. The link alone is not enough:
 * the caller must still hold the session it was issued to (the same portal session, or a signed-in member
 * of the firm with documents:read), so a forwarded or leaked link is useless. Every download is logged.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const claim = verifyDownload(url.searchParams.get("t"));
    if (!claim) return json({ error: "This download link has expired. Go back and open the file again." }, 403);
    const client = await getClientById(claim.c);
    if (!client) return json({ error: "File not found." }, 404);

    let actor: string;
    let who: AuditActor | AuditGuest;
    let actorKind: "client" | "staff";
    if (claim.s.startsWith("staff:")) {
      const g = await requirePermission(req, "documents:read", { firmId: client.firmId });
      if (!g.ok || g.ctx.userId !== claim.s.slice(6) || !staffMayOpenPortal(g.ctx.allowedStartupIds, client.startupId)) return json({ error: "This download link isn't yours." }, 403);
      actor = g.ctx.actor;
      who = g.ctx;
      actorKind = "staff";
    } else {
      const s = await getPortalSession(req);
      if (!s || s.sessionId !== claim.s || s.client.id !== client.id) return json({ error: "Sign in again to download this file." }, 403);
      actor = s.actor;
      who = portalGuest(client, s.actor);
      actorKind = "client";
    }
    const { file, bytes } = await readPortalFile(client, claim.f);
    await logAccess({ firmId: client.firmId, clientId: client.id, actor, actorKind, action: "file.downloaded", fileId: file.id, detail: file.name, req });
    await auditPortal(client, who, "file_downloaded", `Opened "${file.name}" from ${client.name}'s portal`, { fileId: file.id, via: actorKind }, req, file);
    return new Response(Buffer.from(bytes), { headers: portalDownloadHeaders(file.name, file.mime, bytes.length, url.searchParams.get("view") === "1") });
  } catch (err) {
    return portalErrorResponse(err, "Client portal download");
  }
}
