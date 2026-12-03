import { boardQuorum, generalMeetingQuorum, minutesLocked, minutesTimeline, noticeCheck, type Check } from "./rules";
import type { BoardDirector, MeetingDetail } from "./store";

export interface MeetingChecks {
  quorum: Check;
  notice: Check;
  video: Check | null;
  minutes: { locked: boolean; draftDue: string; signDue: string; lockOn: string; overdue: boolean };
}

/** All statutory checks for one meeting, from its details, attendance and the company's directors. */
export function meetingChecks(m: MeetingDetail, directors: BoardDirector[], today = new Date().toISOString().slice(0, 10)): MeetingChecks {
  const active = directors.filter((d) => d.active);
  const general = m.kind === "agm" || m.kind === "egm";
  const present = m.attendance.filter((a) => a.mode === "in_person" || a.mode === "video");
  const strength = m.kind === "committee" ? Math.max(m.attendance.length, 1) : Math.max(active.length, m.attendance.filter((a) => a.capacity === "Director").length);
  const quorum = general
    ? generalMeetingQuorum(present.filter((a) => a.capacity === "Member" || a.capacity === "Proxy" || a.capacity === "Authorised representative").length)
    : boardQuorum(strength, m.attendance.filter((a) => a.capacity === "Director"));
  const independentPresent = present.some((a) => a.directorId && active.find((d) => d.id === a.directorId)?.independent);
  const notice = noticeCheck(m.kind, m.noticeDate, m.date, {
    shorterNoticeConsented: m.shorterNoticeConsent,
    independentDirectorPresent: independentPresent,
    byPost: m.noticeByPost,
  });
  let video: Check | null = null;
  if (m.mode !== "in_person") {
    const missing = [!m.videoLink && "meeting link", !m.recordingLocation && "where the recording is kept"].filter(Boolean);
    video = missing.length
      ? { ok: false, label: "Video details missing", detail: `Add the ${missing.join(" and ")}. Rule 3 needs the meeting recorded and the recording kept safely until the minutes are signed.` }
      : { ok: true, label: "Video meeting ready", detail: "Roll call at the start, every participant must see and hear the others, and keep the recording (Rule 3)." };
  }
  const t = minutesTimeline(m.date);
  const locked = minutesLocked(m.date, m.minutesSignedAt, today) || m.minutesStatus === "final" || m.minutesStatus === "signed";
  const overdue = m.date <= today && m.minutesStatus !== "final" && m.minutesStatus !== "signed" && today > t.signDue;
  return { quorum, notice, video, minutes: { locked, draftDue: t.draftDue, signDue: t.signDue, lockOn: t.lockOn, overdue } };
}
