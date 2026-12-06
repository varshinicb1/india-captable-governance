import { describe, expect, it } from "vitest";
import { computeEntryHash, GENESIS_HASH, verifyAuditRows } from "./audit-chain";

function chain(entries: Array<{ startupId: string | null; resourceType: string; resourceId: string; summary?: string }>) {
  let prev = GENESIS_HASH;
  return entries.map((e, i) => {
    const createdAt = new Date(Date.UTC(2026, 11, 5, 10, 0, i));
    const row = {
      id: `row-${i + 1}`,
      seq: i + 1,
      startupId: e.startupId,
      actor: "Tester",
      action: "test.action",
      resourceType: e.resourceType,
      resourceId: e.resourceId,
      summary: e.summary ?? `Entry ${i + 1}`,
      metadata: { n: i },
      createdAt,
      prevHash: prev,
      entryHash: "",
    };
    row.entryHash = computeEntryHash(prev, {
      seq: row.seq,
      startupId: row.startupId,
      actor: row.actor,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      summary: row.summary,
      metadata: row.metadata,
      createdAtIso: createdAt.toISOString(),
    });
    prev = row.entryHash;
    return row;
  });
}

const CO = "6e30dc7b-5969-46c6-a6aa-da1b9bee69fe";

describe("audit chain after a company is deleted", () => {
  it("stays valid when startup_id was nulled by the old ON DELETE SET NULL", () => {
    const rows = chain([
      { startupId: CO, resourceType: "startup", resourceId: CO },
      { startupId: CO, resourceType: "instrument", resourceId: "i-1" },
      { startupId: null, resourceType: "workspace_user", resourceId: "u-1" },
    ]);
    rows[0]!.startupId = null;
    rows[1]!.startupId = null;
    expect(verifyAuditRows(rows).valid).toBe(true);
  });

  it("still catches a changed payload on such a row", () => {
    const rows = chain([
      { startupId: CO, resourceType: "startup", resourceId: CO },
      { startupId: CO, resourceType: "instrument", resourceId: "i-1" },
    ]);
    rows[1]!.startupId = null;
    rows[1]!.summary = "Edited afterwards";
    const v = verifyAuditRows(rows);
    expect(v.valid).toBe(false);
    expect(v.brokenAtSeq).toBe(2);
  });
});
