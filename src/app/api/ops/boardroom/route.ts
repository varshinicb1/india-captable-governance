import { meetingSchema, meetingStatusSchema } from "@/lib/ops/input";
import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createBoardMeeting,
  listBoardMeetings,
  updateBoardMeetingStatus,
} from "@/lib/ops/extended-store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"), "secretarial");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const meetings = await listBoardMeetings(companyId);
    return NextResponse.json({ meetings }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load board meetings", { error: err instanceof Error ? err.message : String(err) }), "Failed to load board meetings") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "meeting", read.body, async () => {
      const parsed = meetingSchema.safeParse(body);
      if (!parsed.success) return refuseFields(parsed.error);
      const meeting = await createBoardMeeting({ companyId: g.ctx.companyId, ...parsed.data });

      await appendAuditEntry({
        actor: g.ctx.actor,
        action: "BOARD_MEETING_CONVENED",
        resourceType: "ops_board_meeting",
        resourceId: meeting.id,
        summary: `Convened ${meeting.meetingType}: ${meeting.meetingTitle}`,
        metadata: { companyId: meeting.companyId, date: meeting.meetingDate },
      }).catch(() => {});

      const meetings = await listBoardMeetings(meeting.companyId);
      return NextResponse.json({ meeting, meetings }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
    });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to convene meeting", { error: err instanceof Error ? err.message : String(err) }), "Failed to convene meeting") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = meetingStatusSchema.safeParse(read.body);
    if (!parsed.success) return refuseFields(parsed.error);
    const body = parsed.data;
    const g = await requireOpsRecordAccess(req, "write", "ops_board_meetings", body.id, "secretarial");
    if (!g.ok) return g.response;
    await updateBoardMeetingStatus(body.id, body.status);
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "BOARD_MINUTES_UPDATED",
      resourceType: "ops_board_meeting",
      resourceId: body.id,
      summary: `Updated board meeting ${body.id} status to ${body.status}`,
      metadata: { id: body.id, status: body.status },
    }).catch(() => {});
    return NextResponse.json({ ok: true, id: body.id, status: body.status }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to update meeting", { error: err instanceof Error ? err.message : String(err) }), "Failed to update meeting") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
