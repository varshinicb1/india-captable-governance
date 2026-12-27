import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { requireBoardRecordAccess, type BoardRecordKind } from "@/lib/board/guard";
import { meetingChecks } from "@/lib/board/checks";
import { cleanDate, cleanText, parseCommittee, parseDirector } from "@/lib/board/input";
import { parseActionItems, type AttendanceMode, type MeetingKind } from "@/lib/board/rules";
import {
  createActionItem,
  deleteActionItem,
  deleteBoardDirector,
  deleteCommittee,
  finaliseMinutes,
  getMeeting,
  linkMinutesEnvelope,
  listActionItems,
  listBoardDirectors,
  listCommittees,
  markMinutesSigned,
  saveAttendance,
  saveMinutesText,
  setQuorumSummary,
  updateActionItem,
  updateMeetingDetails,
  upsertBoardDirector,
  upsertCommittee,
  type MeetingDetailsPatch,
} from "@/lib/board/store";
import { addVersion, createEnvelope, getEnvelope, listEnvelopes, listVersions } from "@/lib/esign/store";
import { EMAIL_RE } from "@/lib/esign/input";

/**
 * One record of the board module, addressed by id and `?type=` (director, committee, action or meeting).
 * Access is checked against the company that owns the record; other organisations get 404.
 */

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const TYPES: BoardRecordKind[] = ["director", "committee", "action", "meeting"];
const MODES: AttendanceMode[] = ["in_person", "video", "absent", "leave"];
const CAPACITIES = ["Director", "Invitee", "Member", "Proxy", "Authorised representative", "Auditor", "Company Secretary"];

function typeOf(req: Request): BoardRecordKind {
  const t = new URL(req.url).searchParams.get("type") as BoardRecordKind;
  return TYPES.includes(t) ? t : "meeting";
}
const fail = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status, headers: NO_STORE });

async function loadMeeting(companyId: string, id: string) {
  let meeting = await getMeeting(companyId, id);
  if (!meeting) return null;
  // Minutes become signed when the chairperson's e-sign request completes.
  if (meeting.minutesEnvelopeId && meeting.minutesStatus === "final") {
    const env = await getEnvelope(meeting.minutesEnvelopeId, companyId);
    if (env?.status === "completed") {
      await markMinutesSigned(companyId, id, env.signers.map((s) => s.name).join(", "));
      meeting = (await getMeeting(companyId, id))!;
    }
  }
  const [directors, committees, actions, envelopes, versions] = await Promise.all([
    listBoardDirectors(companyId),
    listCommittees(companyId),
    listActionItems(companyId, id),
    listEnvelopes(companyId, { meetingId: id }),
    listVersions(companyId, "minutes", id),
  ]);
  return {
    meeting,
    checks: meetingChecks(meeting, directors),
    directors,
    committees,
    actions,
    envelopes: envelopes.map((e) => ({ ...e, signers: e.signers.map((s) => ({ ...s, signatureImage: null })) })),
    versions,
  };
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const g = await requireBoardRecordAccess(req, "read", "meeting", id);
    if (!g.ok) return g.response;
    const data = await loadMeeting(g.ctx.companyId, id);
    if (!data) return fail("Not found.", 404);
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to load meeting", { error: err instanceof Error ? err.message : String(err) });
    return fail("Could not load the meeting.", 500);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const type = typeOf(req);
    if (type === "meeting") return fail("Meetings stay in the minute book and cannot be deleted.", 405);
    const g = await requireBoardRecordAccess(req, "write", type, id);
    if (!g.ok) return g.response;
    if (type === "director") await deleteBoardDirector(g.ctx.companyId, id);
    else if (type === "committee") await deleteCommittee(g.ctx.companyId, id);
    else await deleteActionItem(g.ctx.companyId, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to delete board record", { error: err instanceof Error ? err.message : String(err) });
    return fail("Could not delete.", 500);
  }
}

function parseDetails(b: Record<string, unknown>): MeetingDetailsPatch {
  const p: MeetingDetailsPatch = {};
  if (typeof b.title === "string" && b.title.trim().length >= 3) p.title = cleanText(b.title, 200);
  if (cleanDate(b.date)) p.date = cleanDate(b.date)!;
  if (["board", "committee", "agm", "egm"].includes(b.kind as string)) p.kind = b.kind as MeetingKind;
  if (typeof b.serial === "string") p.serial = cleanText(b.serial, 40);
  if (typeof b.startTime === "string") p.startTime = cleanText(b.startTime, 20);
  if (b.mode === "in_person" || b.mode === "video" || b.mode === "hybrid") p.mode = b.mode;
  if (typeof b.venue === "string") p.venue = cleanText(b.venue, 300);
  if (typeof b.videoLink === "string") {
    const v = cleanText(b.videoLink, 500);
    p.videoLink = /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : "";
  }
  if (typeof b.recordingLocation === "string") p.recordingLocation = cleanText(b.recordingLocation, 500);
  if ("noticeDate" in b) p.noticeDate = cleanDate(b.noticeDate);
  if (typeof b.noticeByPost === "boolean") p.noticeByPost = b.noticeByPost;
  if (typeof b.shorterNoticeConsent === "boolean") p.shorterNoticeConsent = b.shorterNoticeConsent;
  if (typeof b.chairperson === "string") p.chairperson = cleanText(b.chairperson, 120);
  if (Array.isArray(b.agenda)) p.agenda = (b.agenda as unknown[]).map((a) => cleanText(a, 300)).filter(Boolean).slice(0, 40);
  if (b.status === "held" || b.status === "scheduled") p.status = b.status;
  return p;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const type = typeOf(req);
    const g = await requireBoardRecordAccess(req, "write", type, id);
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const b = read.body as Record<string, unknown>;

    if (type === "director") {
      const d = parseDirector(b);
      if (typeof d === "string") return fail(d);
      await upsertBoardDirector(companyId, { ...d, id });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (type === "committee") {
      const c = parseCommittee(b);
      if (typeof c === "string") return fail(c);
      await upsertCommittee(companyId, { ...c, id });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (type === "action") {
      await updateActionItem(companyId, id, {
        title: typeof b.title === "string" && b.title.trim().length >= 3 ? cleanText(b.title, 300) : undefined,
        owner: typeof b.owner === "string" ? cleanText(b.owner, 120) : undefined,
        dueDate: "dueDate" in b ? cleanDate(b.dueDate) : undefined,
        status: b.status === "done" || b.status === "open" ? b.status : undefined,
      });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }

    const current = await loadMeeting(companyId, id);
    if (!current) return fail("Not found.", 404);
    const { meeting, checks } = current;

    switch (b.action) {
      case "details": {
        const p = parseDetails(b);
        if (b.committeeId !== undefined) p.committeeId = current.committees.find((c) => c.id === b.committeeId)?.id ?? null;
        await updateMeetingDetails(companyId, id, p);
        break;
      }
      case "attendance": {
        if (!Array.isArray(b.rows) || b.rows.length > 300) return fail("Attendance list is not valid.");
        const directorIds = new Set(current.directors.map((d) => d.id));
        const rows = (b.rows as Array<Record<string, unknown>>).map((r) => ({
          directorId: typeof r.directorId === "string" && directorIds.has(r.directorId) ? r.directorId : null,
          name: cleanText(r.name, 120),
          capacity: CAPACITIES.includes(r.capacity as string) ? (r.capacity as string) : "Director",
          mode: MODES.includes(r.mode as AttendanceMode) ? (r.mode as AttendanceMode) : "in_person",
          interested: r.interested === true,
          shares: r.shares == null || r.shares === "" || !(Number(r.shares) >= 0) ? null : Number(r.shares),
        }));
        if (rows.some((r) => r.name.length < 2)) return fail("Every attendee needs a name.");
        await saveAttendance(companyId, id, rows);
        const fresh = await loadMeeting(companyId, id);
        if (fresh) await setQuorumSummary(companyId, id, `${fresh.checks.quorum.label}: ${fresh.checks.quorum.detail}`);
        break;
      }
      case "minutes_save":
      case "minutes_circulate": {
        if (checks.minutes.locked) return fail("These minutes are locked: they were entered in the minute book, or 30 days have passed since the meeting.", 409);
        const text = typeof b.text === "string" ? b.text.replace(/\r\n?/g, "\n").slice(0, 100_000) : "";
        if (text.trim().length < 20) return fail("Write the minutes before saving.");
        if (text !== meeting.minutesText) {
          await addVersion({ companyId, subjectType: "minutes", subjectId: id, title: `Minutes: ${meeting.title}`, body: text, note: cleanText(b.note, 200) || (b.action === "minutes_circulate" ? "Circulated to directors" : "Saved"), createdBy: g.ctx.actor });
        }
        await saveMinutesText(companyId, id, text, b.action === "minutes_circulate" || meeting.minutesStatus === "circulated" ? "circulated" : "draft");
        break;
      }
      case "minutes_finalise": {
        if (meeting.minutesStatus === "final" || meeting.minutesStatus === "signed") return fail("Already entered in the minute book.", 409);
        const r = await finaliseMinutes(companyId, id);
        if (!r) return fail("Save the minutes first.", 409);
        await appendAuditEntry({ actor: g.ctx.actor, action: "BOARD_MINUTES_UPDATED", resourceType: "ops_board_meeting", resourceId: id, summary: `Entered minutes of "${meeting.title}" in the minute book, pages ${r.pageFrom}-${r.pageTo}`, metadata: { companyId, hash: r.hash } }).catch(() => {});
        break;
      }
      case "minutes_sign": {
        if (meeting.minutesStatus !== "final") return fail("Enter the minutes in the minute book before sending them for signature.", 409);
        const name = cleanText(b.name, 120) || meeting.chairperson;
        const email = cleanText(b.email, 254).toLowerCase();
        if (name.length < 2 || !EMAIL_RE.test(email)) return fail("Enter the chairperson's name and email.");
        const body = `${meeting.minutesText}\n\n---\nMinute book: ${meeting.minutesBook}, pages ${meeting.minutesPageFrom} to ${meeting.minutesPageTo}\nMinutes fingerprint (SHA-256): ${meeting.minutesHash}`;
        const envId = await createEnvelope({ companyId, kind: "minutes", rule: "all_sign", title: `Minutes: ${meeting.title} (${meeting.date})`, body, meetingId: id, signers: [{ name, email, role: "Chairperson" }], createdBy: g.ctx.actor, dueAt: new Date(Date.now() + 14 * 86_400_000).toISOString() });
        await linkMinutesEnvelope(companyId, id, envId);
        return NextResponse.json({ ok: true, envelopeId: envId }, { headers: NO_STORE });
      }
      case "extract_actions": {
        const existing = new Set(current.actions.map((a) => a.title.toLowerCase()));
        let added = 0;
        for (const it of parseActionItems(meeting.minutesText)) {
          if (existing.has(it.title.toLowerCase()) || /\[(follow-up|owner)\]/i.test(it.title)) continue;
          await createActionItem(companyId, { meetingId: id, title: it.title, owner: it.owner ?? "", dueDate: cleanDate(it.due), createdBy: g.ctx.actor });
          added++;
        }
        return NextResponse.json({ ...(await loadMeeting(companyId, id)), added }, { headers: NO_STORE });
      }
      default:
        return fail("Unknown action.");
    }
    return NextResponse.json(await loadMeeting(companyId, id), { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to update board record", { error: err instanceof Error ? err.message : String(err) });
    return fail("Could not update.", 500);
  }
}
