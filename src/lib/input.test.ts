import { describe, expect, it } from "vitest";
import { isRealDate, moneyAmount, realDate, wholeCount } from "./input";
import { readJson } from "./access/http";

const post = (body?: string) => new Request("http://localhost/x", { method: "POST", body });

describe("Reading a request body", () => {
  it.each([
    ["empty", undefined, /empty/i],
    ["blank", "  ", /empty/i],
    ["broken", "{oops", /JSON/],
    ["null", "null", /details/i],
    ["a list", "[]", /details/i],
    ["text", '"x"', /details/i],
    ["a null character in a name", '{"name":"A\\u0000B"}', /character/i],
    ["a null character deep inside", '{"a":[{"b":"\\u0000"}]}', /character/i],
  ])("answers 400 with a reason when the body is %s", async (_n, body, reason) => {
    const r = await readJson(post(body));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.response.status).toBe(400);
    expect((await r.response.json()).error).toMatch(reason);
  });

  it("allows an empty body where the route needs nothing, but still refuses broken JSON", async () => {
    const r = await readJson(post(), { optional: true });
    expect(r.ok && r.body).toEqual({});
    expect((await readJson(post("{oops"), { optional: true })).ok).toBe(false);
  });

  it("passes on a good body", async () => {
    const r = await readJson(post('{"name":"Café \\\\u0000","n":1}'));
    expect(r.ok && r.body).toEqual({ name: "Café \\u0000", n: 1 });
  });
});

describe("Dates and numbers", () => {
  it("knows a real day from one that isn't", () => {
    expect(["2026-02-28", "2028-02-29", "2026-12-31"].every(isRealDate)).toBe(true);
    expect(["2026-02-31", "2026-02-29", "never", "31/31", "2026-13-01", "", "0000-00-00", "2026-1-5"].some(isRealDate)).toBe(false);
    expect(realDate().safeParse("2026-02-31").success).toBe(false);
  });

  it("takes whole counts and refuses parts, text, negatives and huge numbers", () => {
    const c = wholeCount("shares");
    expect(c.parse(100)).toBe(100);
    expect(c.parse("2500")).toBe(2500);
    for (const bad of [1.5, "ten", -1, 1e30, NaN, true, [], ""]) expect(c.safeParse(bad).success, String(bad)).toBe(false);
  });

  it("takes an amount and refuses text, negatives and huge numbers", () => {
    const m = moneyAmount("Salary");
    expect(m.parse("1800000")).toBe(1_800_000);
    expect(m.parse(12.5)).toBe(12.5);
    for (const bad of ["lots", -1, 1e30, true, null, ""]) expect(m.safeParse(bad).success, String(bad)).toBe(false);
  });
});
