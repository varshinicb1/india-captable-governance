import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { cleanDate, cleanText, parseCommittee, parseDirector } from "@/lib/board/input";
import type { MeetingKind } from "@/lib/board/rules";
import {
  createActionItem,
  createMeeting,
  getMeeting,
  listActionItems,
  listBoardDirectors,
  listCommittees,
  upsertBoardDirector,
  upsertCommittee,
} from "@/lib/board/store";

/** Company-level board data: directors, committees and action items; POST adds one of them or a meeting. */

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const KINDS: MeetingKind[] = ["board", "committee", "agm", "egm"];

async function snapshot(companyId: string) {
  const [directors, committees, actions] = await Promise.all([listBoardDirectors(companyId), listCommittees(companyId), listActionItems(companyId)]);
  return { directors, committees, actions };
}

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"), "secretarial");
    if (!g.ok) return g.response;
    return NextResponse.json(await snapshot(g.ctx.companyId), { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to load board data", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not load board data." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: Request) {
  try {
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const b = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof b.companyId === "string" ? b.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const fail = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status, headers: NO_STORE });

    if (b.type === "director") {
      const d = parseDirector(b);
      if (typeof d === "string") return fail(d);
      await upsertBoardDirector(companyId, d);
    } else if (b.type === "committee") {
      const c = parseCommittee(b);
      if (typeof c === "string") return fail(c);
      await upsertCommittee(companyId, c);
    } else if (b.type === "action") {
      const title = cleanText(b.title, 300);
      if (title.length < 3) return fail("Describe the action.");
      // A linked meeting must belong to the same company.
      const meetingId = typeof b.meetingId === "string" && b.meetingId ? b.meetingId.slice(0, 100) : null;
      if (meetingId && !(await getMeeting(companyId, meetingId))) return fail("Meeting not found.", 404);
      await createActionItem(companyId, { meetingId, title, owner: cleanText(b.owner, 120), dueDate: cleanDate(b.dueDate), createdBy: g.ctx.actor });
    } else if (b.type === "meeting") {
      const title = cleanText(b.title, 200);
      const date = cleanDate(b.date);
      const kind = KINDS.includes(b.kind as MeetingKind) ? (b.kind as MeetingKind) : "board";
      if (title.length < 3) return fail("Give the meeting a title.");
      if (!date) return fail("Choose the meeting date.");
      const agenda = Array.isArray(b.agenda) ? (b.agenda as unknown[]).map((a) => cleanText(a, 300)).filter(Boolean).slice(0, 40) : [];
      let committeeId: string | null = null;
      if (kind === "committee") {
        committeeId = (await listCommittees(companyId)).find((c) => c.id === b.committeeId)?.id ?? null;
        if (!committeeId) return fail("Choose the committee.");
      }
      const id = await createMeeting(companyId, { title, kind, date, agenda, committeeId });
      await appendAuditEntry({ actor: g.ctx.actor, action: "BOARD_MEETING_CONVENED", resourceType: "ops_board_meeting", resourceId: id, summary: `Scheduled ${kind} meeting: ${title}`, metadata: { companyId, date } }).catch(() => {});
      return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
    } else {
      return fail("Unknown record type.");
    }
    return NextResponse.json(await snapshot(companyId), { status: 201, headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to save board record", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not save." }, { status: 500, headers: NO_STORE });
  }
}
