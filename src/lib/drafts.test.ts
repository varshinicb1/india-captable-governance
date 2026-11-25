import { describe, expect, it } from "vitest";
import { DISCLAIMER, DRAFT_TYPES, renderDraft, type DraftInputs } from "./drafts";
import { linkState } from "./dataroom";

const sampleInputs: DraftInputs = {
  companyName: "Kaveri Agritech Pvt Ltd",
  cin: "U01100KA2021PTC000101 (SYNTHETIC)",
  meetingDate: "2026-12-10",
  meetingTime: "11:00 IST",
  venue: "Bengaluru / VC",
  chair: "Rohan Deshmukh (synthetic)",
  agenda: "Approve Series A CCPS\nApprove ESOP pool expansion",
  instrument: "Series A CCPS",
  sharesOrAmount: "1,500,000 shares",
  allottee: "Deccan Growth Ventures (synthetic)",
  issuePrice: "₹100.00",
  signatory: "Rohan Deshmukh, Director (synthetic)",
  resolutionKind: "Special",
};

describe("secretarial drafts", () => {
  it("always embeds mandatory qualified-review disclaimer across every draft type", () => {
    for (const dt of DRAFT_TYPES) {
      const rendered = renderDraft(dt.value, sampleInputs);
      expect(rendered.title.length).toBeGreaterThan(5);
      expect(rendered.body).toContain(DISCLAIMER);
      expect(rendered.body).toContain("KAVERI AGRITECH PVT LTD");
      expect(rendered.body).toContain("U01100KA2021PTC000101 (SYNTHETIC)");
    }
  });

  it("references key MCA forms in resolutions and filing checklist without claiming filing occurred", () => {
    const checklist = renderDraft("filing_checklist", sampleInputs);
    expect(checklist.body).toContain("PAS-3");
    expect(checklist.body).toContain("MGT-14");
    expect(checklist.body).toContain("SH-7");
    expect(checklist.body).toContain("SH-4");
    expect(checklist.body).toContain("NOTHING HAS BEEN FILED");

    const boardRes = renderDraft("board_resolution", sampleInputs);
    expect(boardRes.body).toContain("NOT YET PASSED");
    expect(boardRes.body).toContain("PAS-3");
    expect(boardRes.body).toContain("SH-4");

    const shRes = renderDraft("shareholder_resolution", sampleInputs);
    expect(shRes.body).toContain("SPECIAL RESOLUTION");
    expect(shRes.body).toContain("MGT-14");
    expect(shRes.body).toContain("SH-7");
  });

  it("handles blank inputs gracefully with bracketed placeholders", () => {
    const rendered = renderDraft("board_notice", {
      companyName: "",
      meetingDate: "",
      meetingTime: "",
      venue: "",
      chair: "",
      agenda: "",
      instrument: "",
      sharesOrAmount: "",
      allottee: "",
      issuePrice: "",
      signatory: "",
    });
    expect(rendered.body).toContain("[Company Name]");
    expect(rendered.body).toContain("[Agenda item 1]");
  });
});

describe("data room link states", () => {
  const now = new Date("2026-11-26T00:00:00Z");
  it("classifies active, expired, and revoked links deterministically", () => {
    expect(linkState({ expiresAt: new Date("2026-12-01T00:00:00Z"), revokedAt: null }, now)).toBe("active");
    expect(linkState({ expiresAt: new Date("2026-11-20T00:00:00Z"), revokedAt: null }, now)).toBe("expired");
    expect(linkState({ expiresAt: new Date("2026-12-01T00:00:00Z"), revokedAt: new Date("2026-11-25T00:00:00Z") }, now)).toBe("revoked");
  });
});
