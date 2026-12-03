/**
 * Plain-text drafts for board work: circular resolutions, minutes, AGM notice, directors' report outline
 * and attendance sheets. Drafts for CS review; nothing here files anything.
 */

export interface DraftCompany {
  companyName: string;
  cin: string;
  registeredAddress: string;
  email?: string;
}

function header(c: DraftCompany): string {
  return [c.companyName.toUpperCase(), c.cin ? `CIN: ${c.cin}` : null, c.registeredAddress || null].filter(Boolean).join("\n");
}

function longDate(d: string): string {
  const dt = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function circularResolutionDraft(c: DraftCompany, subject: string, resolution: string, circulatedOn: string, replyBy: string): string {
  return `${header(c)}

DRAFT RESOLUTION FOR APPROVAL BY CIRCULATION
(Section 175 of the Companies Act, 2013 and Secretarial Standard 1)

Subject: ${subject}

Circulated on: ${longDate(circulatedOn)}
Please signify your assent or dissent by: ${longDate(replyBy)}

"RESOLVED THAT ${resolution.trim().replace(/^RESOLVED THAT\s*/i, "")}"

"RESOLVED FURTHER THAT any Director of the Company be and is hereby severally authorised to do all such acts, deeds and things as may be necessary to give effect to this resolution."

Notes
1. This resolution is passed if approved by a majority of the directors entitled to vote. Interested directors do not vote.
2. If one third or more of the directors ask for it to be decided at a meeting, it will be placed before a board meeting instead.
3. The resolution will be noted at the next board meeting and recorded in its minutes.`;
}

export function minutesDraft(input: {
  company: DraftCompany;
  kind: "board" | "committee" | "agm" | "egm";
  serial: string;
  date: string;
  time: string;
  venue: string;
  mode: "in_person" | "video" | "hybrid";
  chairperson: string;
  present: string[];
  byVideo: string[];
  leave: string[];
  invitees: string[];
  agenda: string[];
}): string {
  const title =
    input.kind === "agm" ? "ANNUAL GENERAL MEETING" : input.kind === "egm" ? "EXTRAORDINARY GENERAL MEETING" : input.kind === "committee" ? "COMMITTEE MEETING" : "MEETING OF THE BOARD OF DIRECTORS";
  const where =
    input.mode === "video"
      ? "through video conferencing (Rule 3 of the Companies (Meetings of Board and its Powers) Rules, 2014)"
      : input.mode === "hybrid"
        ? `at ${input.venue || "the registered office"}, with some participants joining by video conferencing`
        : `at ${input.venue || "the registered office of the Company"}`;
  const lines = [
    header(input.company),
    "",
    `MINUTES OF THE ${input.serial} ${title} OF ${input.company.companyName.toUpperCase()} HELD ON ${longDate(input.date).toUpperCase()}${input.time ? ` AT ${input.time}` : ""} ${where.toUpperCase()}`,
    "",
    "PRESENT",
    ...input.present.map((p) => `  ${p}`),
    ...(input.byVideo.length ? ["Present through video conferencing", ...input.byVideo.map((p) => `  ${p}`)] : []),
    ...(input.invitees.length ? ["In attendance", ...input.invitees.map((p) => `  ${p}`)] : []),
    "",
    `1. CHAIRPERSON\n${input.chairperson || "[Name]"} took the chair. ${input.mode !== "in_person" ? "The Chairperson took a roll call and confirmed that every participant could see and hear the proceedings, and that the meeting was being recorded." : ""}`.trim(),
    "",
    "2. QUORUM\nThe requisite quorum being present, the Chairperson called the meeting to order.",
    "",
    `3. LEAVE OF ABSENCE\n${input.leave.length ? `Leave of absence was granted to ${input.leave.join(", ")}.` : "No leave of absence was requested."}`,
    "",
    ...input.agenda.flatMap((a, i) => [`${i + 4}. ${a.toUpperCase()}`, "[Discussion and resolution text]", "ACTION: [follow-up] @[owner] by [YYYY-MM-DD]", ""]),
    `${input.agenda.length + 4}. VOTE OF THANKS\nThere being no other business, the meeting concluded with a vote of thanks to the chair.`,
    "",
    "",
    "Date of entry in minute book:",
    "Place:",
    "",
    "Chairperson",
  ];
  return lines.join("\n");
}

export function agmNoticeDraft(c: DraftCompany, input: { agmNumber: string; date: string; time: string; venue: string; fyEnd: string; appointAuditor: boolean; auditorName?: string; byVideo?: boolean }): string {
  const fyLabel = longDate(input.fyEnd);
  return `${header(c)}

NOTICE

NOTICE is hereby given that the ${input.agmNumber} Annual General Meeting of the members of ${c.companyName} will be held on ${longDate(input.date)} at ${input.time || "[time]"} ${input.byVideo ? "through video conferencing / other audio-visual means" : `at ${input.venue || "the registered office of the Company"}`} to transact the following business:

ORDINARY BUSINESS

1. To receive, consider and adopt the audited financial statements of the Company for the financial year ended ${fyLabel}, together with the reports of the Board of Directors and the Auditors thereon.
${input.appointAuditor ? `
2. To appoint ${input.auditorName || "[auditor name and firm registration number]"} as Statutory Auditors of the Company for a term of five years, to hold office from the conclusion of this meeting until the conclusion of the sixth Annual General Meeting, and to fix their remuneration (Section 139).
` : ""}
By order of the Board
For ${c.companyName}


Director
DIN:
Place:
Date:

NOTES
1. A member entitled to attend and vote may appoint a proxy to attend and vote instead of themselves; a proxy need not be a member. Proxy forms (MGT-11) must reach the registered office at least 48 hours before the meeting.
2. Corporate members should send a certified copy of the board resolution authorising their representative (Section 113).
3. The audited financial statements and the Board's report are enclosed (Section 136).
4. The registers and documents required to be kept open for inspection will be available at the meeting.${input.byVideo ? "\n5. Members can join the meeting through the link to be shared by email. Participation by video conferencing counts for quorum." : ""}

Shorter notice: if this notice is sent less than 21 clear days before the meeting, members holding at least 95% of the voting power must consent in writing (Section 101(1)).`;
}

export function directorsReportOutline(c: DraftCompany, fyEnd: string): string {
  return `${header(c)}

BOARD'S REPORT (OUTLINE)
For the financial year ended ${longDate(fyEnd)}
Prepared under Section 134 of the Companies Act, 2013 and Rule 8 of the Companies (Accounts) Rules, 2014.

To the Members,
Your Directors present the report on the business and operations of the Company with the audited financial statements for the financial year.

1. Financial summary and state of the company's affairs
2. Change in the nature of business, if any
3. Dividend and transfer to reserves
4. Share capital: allotments, ESOPs and other changes during the year
5. Material changes and commitments after the year end
6. Directors and Key Managerial Personnel: appointments and resignations
7. Number of board meetings held during the year (with dates)
8. Directors' Responsibility Statement (Section 134(5))
9. Statutory auditors and their report: explanations on any qualification
10. Particulars of loans, guarantees and investments (Section 186)
11. Related party transactions (Section 188; Form AOC-2 if applicable)
12. Conservation of energy, technology absorption, foreign exchange earnings and outgo
13. Risk management policy
14. Corporate Social Responsibility (if Section 135 applies)
15. Deposits (Chapter V)
16. Significant orders passed by regulators or courts
17. Internal financial controls
18. Sexual harassment of women at workplace: Internal Committee and cases (POSH Act)
19. Maintenance of cost records (if applicable)
20. Annual return: web link or extract (Section 92(3))
21. Acknowledgements

Small companies and one person companies may give the abridged report allowed by Rule 8A.

For and on behalf of the Board


Director (DIN)            Director (DIN)
Place:
Date:`;
}

export function attendanceSheet(c: DraftCompany, title: string, date: string, people: Array<{ name: string; capacity: string; shares?: number }>): string {
  const rows = people.map((p, i) => `${String(i + 1).padStart(2, " ")}. ${p.name.padEnd(32, " ")} ${p.capacity.padEnd(14, " ")} ${p.shares != null ? String(p.shares).padStart(10, " ") : "".padStart(10, " ")}   ________________`);
  return `${header(c)}

ATTENDANCE REGISTER
${title}
Date: ${longDate(date)}

 #  Name                             Capacity        Shares held   Signature
${rows.join("\n")}
`;
}
