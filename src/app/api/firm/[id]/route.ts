import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getRequestForFirm, listUdins, setUdinStatus, updateRequestStatus } from "@/lib/firm/store";
import { notifyClientUsers } from "@/lib/firm/notify";

export const dynamic = "force-dynamic";

const schema = z.object({ action: z.enum(["accept", "reopen", "cancel", "remind", "revoke", "restore"]) });

/**
 * Changes one firm record: a document request (req_…) or a UDIN log entry (udin_…). The record must belong
 * to the caller's active organisation; anything else is reported as not found.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const parsed = await parseJson(req, schema);
    if (!parsed.ok) return parsed.response;
    const { action } = parsed.data;
    const isUdin = id.startsWith("udin_");
    const g = await requirePermission(req, isUdin ? "filings:write" : "documents:write");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const notFound = NextResponse.json({ error: "Not found.", code: "not_found" }, { status: 404 });

    // Checked before anything changes: a member limited to some clients can't touch the others' records.
    const allowed = g.ctx.allowedStartupIds;
    const mayTouch = (startupId: string | null) => !allowed || (startupId !== null && allowed.has(startupId));

    if (isUdin) {
      if (action !== "revoke" && action !== "restore") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
      const existing = allowed ? (await listUdins(firmId)).find((u) => u.id === id) : null;
      if (allowed && (!existing || !mayTouch(existing.startupId))) return notFound;
      const row = await setUdinStatus(firmId, id, action === "revoke" ? "revoked" : "active");
      if (!row) return notFound;
      await appendAuditEntry({
        startupId: row.startupId,
        actor: g.ctx.actor,
        action: `firm.udin_${action}d`,
        resourceType: "udin",
        resourceId: row.id,
        summary: `UDIN ${row.udin} marked ${row.status}`,
        silentRealtime: true,
      });
      return NextResponse.json({ ok: true, entry: row });
    }

    if (!["accept", "reopen", "cancel", "remind"].includes(action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    const current = await getRequestForFirm(firmId, id);
    if (!current || !mayTouch(current.startupId)) return notFound;
    if (action === "remind") {
      if (current.status !== "open") return NextResponse.json({ error: "Only open requests can be chased." }, { status: 409 });
      const sent = await notifyClientUsers(current.startupId, {
        kind: "deadline",
        dedupeKey: `docreq:nudge:${current.id}:${current.remindersSent + 1}`,
        title: `Reminder from your CA/CS: ${current.title}`,
        body: `Due ${current.dueDate}`,
        url: "/requests",
        severity: current.dueDate < new Date().toISOString().slice(0, 10) ? "late" : "due",
      });
      const row = await updateRequestStatus(firmId, id, "reminded");
      return NextResponse.json({ ok: true, request: row, notified: sent });
    }
    const row = await updateRequestStatus(firmId, id, action as "accept" | "reopen" | "cancel");
    if (!row) return notFound;
    return NextResponse.json({ ok: true, request: row });
  } catch (err) {
    return serverError(err, "Update firm record");
  }
}
