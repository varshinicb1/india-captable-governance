import { describe, expect, it } from "vitest";
import { CAP_TABLE_TABS, groupsWithout, hasTab, PRACTICE_TABS } from "./tab-groups";

describe("page tabs", () => {
  it("are five on the firm page and five on the cap table", () => {
    expect(PRACTICE_TABS.map((g) => g.label)).toEqual(["Clients", "Work", "Requests", "Team", "Settings"]);
    expect(CAP_TABLE_TABS).toHaveLength(5);
  });
  it("still answer to every address used before", () => {
    for (const id of ["clients", "workload", "requests", "auto", "fees", "portals", "mca", "dsc", "udin", "onboard", "brand", "draft", "certs"]) expect(hasTab(PRACTICE_TABS, id), id).toBe(true);
    for (const id of ["captable", "registers", "filings", "round", "waterfall", "equity", "drafts", "dataroom", "agreements", "reports", "privacy"]) expect(hasTab(CAP_TABLE_TABS, id), id).toBe(true);
  });
  it("leave out what someone doesn't have, and a tab with nothing left", () => {
    const left = groupsWithout(CAP_TABLE_TABS, new Set(["filings", "drafts", "registers"]));
    expect(left.map((g) => g.label)).toEqual(["Cap table", "Plan", "Share", "Reports"]);
    expect(hasTab(left, "filings")).toBe(false);
  });
});
