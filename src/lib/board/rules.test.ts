import { describe, expect, it } from "vitest";
import { agmTimeline, boardFrequencyCheck, boardQuorum, minutesLocked, minutesPageCount, noticeCheck, parseActionItems, wordDiff } from "./rules";
import { decideOutcome, documentHash, eventHash, EVENT_GENESIS, verifyEventChain, validSignatureImage, type EnvelopeEvent } from "@/lib/esign/core";

describe("board quorum (Sec 174)", () => {
  const present = (n: number, interested = 0) =>
    Array.from({ length: n }, (_, i) => ({ mode: "in_person" as const, interested: i < interested }));
  it("needs one third or two, whichever is higher", () => {
    expect(boardQuorum(3, present(2)).ok).toBe(true);
    expect(boardQuorum(3, present(1)).ok).toBe(false);
    expect(boardQuorum(9, present(2)).required).toBe(3);
    expect(boardQuorum(9, present(3)).ok).toBe(true);
  });
  it("does not count interested directors, and drops to two non-interested when they are two thirds or more", () => {
    expect(boardQuorum(3, present(2, 1)).ok).toBe(false);
    const q = boardQuorum(6, [...present(4, 4), ...present(2)]);
    expect(q.required).toBe(2);
    expect(q.ok).toBe(true);
  });
  it("counts video attendance but not absentees", () => {
    expect(boardQuorum(3, [{ mode: "video", interested: false }, { mode: "in_person", interested: false }]).ok).toBe(true);
    expect(boardQuorum(3, [{ mode: "absent", interested: false }, { mode: "in_person", interested: false }]).ok).toBe(false);
  });
});

describe("notice periods", () => {
  it("board: 7 days, shorter only with an independent director", () => {
    expect(noticeCheck("board", "2026-12-01", "2026-12-08").ok).toBe(true);
    expect(noticeCheck("board", "2026-12-03", "2026-12-08").ok).toBe(false);
    expect(noticeCheck("board", "2026-12-03", "2026-12-08", { independentDirectorPresent: true }).ok).toBe(true);
  });
  it("general meeting: 21 clear days or 95% consent", () => {
    expect(noticeCheck("agm", "2026-09-01", "2026-09-23").ok).toBe(true); // 21 clear days
    expect(noticeCheck("agm", "2026-09-02", "2026-09-23").ok).toBe(false);
    expect(noticeCheck("agm", "2026-09-02", "2026-09-23", { shorterNoticeConsented: true }).ok).toBe(true);
    expect(noticeCheck("agm", "2026-09-01", "2026-09-23", { byPost: true }).ok).toBe(false);
  });
});

describe("meeting frequency (Sec 173)", () => {
  it("four meetings with gaps of at most 120 days", () => {
    expect(boardFrequencyCheck(["2026-01-10", "2026-04-20", "2026-08-01", "2026-11-20"], 2026, false).ok).toBe(true);
    expect(boardFrequencyCheck(["2026-01-10", "2026-06-20", "2026-08-01", "2026-11-20"], 2026, false).ok).toBe(false);
  });
  it("startups: one in each half, 90 days apart", () => {
    expect(boardFrequencyCheck(["2026-03-01", "2026-09-01"], 2026, true).ok).toBe(true);
    expect(boardFrequencyCheck(["2026-06-20", "2026-07-10"], 2026, true).ok).toBe(false);
  });
});

describe("AGM timeline (Sec 96)", () => {
  it("is due within six months of the year end", () => {
    const t = agmTimeline("2026-03-31");
    expect(t.deadline).toBe("2026-09-30");
    expect(t.steps.find((s) => s.key === "notice")!.due <= "2026-09-03").toBe(true);
    expect(t.steps.find((s) => s.key === "aoc4")!.due > t.agmDate).toBe(true);
  });
  it("first AGM within nine months, and never later than 15 months after the last one", () => {
    expect(agmTimeline("2026-03-31", { firstAgm: true }).deadline).toBe("2026-12-31");
    expect(agmTimeline("2026-03-31", { lastAgmDate: "2025-06-10" }).deadline).toBe("2026-09-10");
  });
});

describe("minutes", () => {
  it("lock once signed or 30 days after the meeting", () => {
    expect(minutesLocked("2026-11-01", null, "2026-11-20")).toBe(false);
    expect(minutesLocked("2026-11-01", null, "2026-12-03")).toBe(true);
    expect(minutesLocked("2026-11-01", "2026-11-05T00:00:00Z", "2026-11-06")).toBe(true);
  });
  it("count pages", () => {
    expect(minutesPageCount("short")).toBe(1);
    expect(minutesPageCount(Array(81).fill("line").join("\n"))).toBe(3);
  });
  it("turn ACTION lines into action items", () => {
    const items = parseActionItems("1. ALLOTMENT\nACTION: File PAS-3 @Priya Shah by 2026-12-20\n- [ ] Update register of members (Rahul)\nNot an action");
    expect(items).toEqual([
      { title: "File PAS-3", owner: "Priya Shah", due: "2026-12-20" },
      { title: "Update register of members", owner: "Rahul", due: null },
    ]);
  });
  it("redline compares by word", () => {
    const d = wordDiff("allot 100 shares to Asha", "allot 150 shares to Asha Rao");
    expect(d.filter((p) => p.kind === "del").map((p) => p.text.trim())).toEqual(["100"]);
    expect(d.filter((p) => p.kind === "add").map((p) => p.text.trim())).toEqual(["150", "Rao"]);
  });
});

describe("approval rules", () => {
  const d = (decision: string | null, interested = false, weight = 1) => ({ decision: decision as never, interested, weight });
  it("Sec 175: majority of directors entitled to vote", () => {
    expect(decideOutcome("sec175", [d("approve"), d("approve"), d(null)], false).status).toBe("passed");
    expect(decideOutcome("sec175", [d("approve"), d(null), d(null)], false).status).toBe("sent");
    expect(decideOutcome("sec175", [d("approve"), d("dissent"), d("dissent")], false).status).toBe("failed");
    // Interested director doesn't vote: 1 of 2 entitled is not a majority.
    expect(decideOutcome("sec175", [d("approve", true), d("approve"), d(null)], false).status).toBe("sent");
    expect(decideOutcome("sec175", [d("approve"), d(null), d(null)], true).status).toBe("failed");
  });
  it("Sec 175: one third asking for a meeting sends it to a meeting", () => {
    expect(decideOutcome("sec175", [d("request_meeting"), d(null), d(null)], false).status).toBe("referred_to_meeting");
    expect(decideOutcome("sec175", [d("request_meeting"), d(null), d(null), d(null)], false).status).toBe("sent");
  });
  it("members: ordinary, special and 95% consent weighted by shares", () => {
    expect(decideOutcome("ordinary", [d("for", false, 60), d("against", false, 40)], false).status).toBe("passed");
    expect(decideOutcome("special", [d("for", false, 70), d("against", false, 30)], false).status).toBe("failed");
    expect(decideOutcome("special", [d("for", false, 75), d("against", false, 25)], false).status).toBe("passed");
    expect(decideOutcome("special", [d("for", false, 80), d(null, false, 20)], false).status).toBe("passed");
    expect(decideOutcome("consent_95", [d("for", false, 94), d(null, false, 6)], false).status).toBe("sent");
    expect(decideOutcome("consent_95", [d("for", false, 95), d(null, false, 5)], false).status).toBe("passed");
    expect(decideOutcome("consent_95", [d("for", false, 90), d("against", false, 10)], false).status).toBe("failed");
  });
  it("everyone signs: completes only when all have signed", () => {
    expect(decideOutcome("all_sign", [d("sign"), d(null)], false).status).toBe("sent");
    expect(decideOutcome("all_sign", [d("sign"), d("sign")], false).status).toBe("completed");
    expect(decideOutcome("all_sign", [d("sign"), d("decline")], false).status).toBe("failed");
  });
});

describe("evidence", () => {
  it("document hash ignores line-ending style but not content", () => {
    expect(documentHash("T", "a\r\nb")).toBe(documentHash("T", "a\nb"));
    expect(documentHash("T", "a\nb")).not.toBe(documentHash("T", "a\nc"));
  });
  it("event chain detects tampering", () => {
    const events: EnvelopeEvent[] = [];
    let prev = EVENT_GENESIS;
    for (let i = 1; i <= 3; i++) {
      const e = { seq: i, at: `2026-12-0${i}T00:00:00.000Z`, actor: "a", action: "x", ip: null, userAgent: null, detail: { i } };
      const hash = eventHash(prev, e);
      events.push({ ...e, prevHash: prev, hash });
      prev = hash;
    }
    expect(verifyEventChain(events).valid).toBe(true);
    events[1] = { ...events[1]!, actor: "someone else" };
    expect(verifyEventChain(events)).toEqual({ valid: false, brokenAt: 2 });
  });
  it("accepts only small PNG signatures", () => {
    expect(validSignatureImage("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(validSignatureImage("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(validSignatureImage(`data:image/png;base64,${"A".repeat(90_000)}`)).toBe(false);
  });
});
