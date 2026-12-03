import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  createBoardMeeting,
  listBoardMeetings,
  updateBoardMeetingStatus,
  type OpsBoardMeetingRecord,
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
    const body = (await req.json()) as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    const meetingTitle = typeof body.meetingTitle === "string" ? body.meetingTitle.trim() : "";
    if (meetingTitle.length < 3) {
      return NextResponse.json({ error: "Meeting or resolution title is required." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    const meeting = await createBoardMeeting({
      companyId: g.ctx.companyId,
      meetingTitle,
      meetingType:
        body.meetingType === "Written Consent" || body.meetingType === "AGM / Stockholder"
          ? body.meetingType
          : "Board Meeting",
      meetingDate: typeof body.meetingDate === "string" ? body.meetingDate : new Date().toISOString().slice(0, 10),
      agendaSummary: typeof body.agendaSummary === "string" ? body.agendaSummary : "",
      quorumStatus: typeof body.quorumStatus === "string" ? body.quorumStatus : "Quorum Confirmed",
    });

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
    const body = (await req.json()) as { id?: string; status?: OpsBoardMeetingRecord["status"] };
    if (!body.id || !body.status) {
      return NextResponse.json({ error: "Valid meeting id and status required." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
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
