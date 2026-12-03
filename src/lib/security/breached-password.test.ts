import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { isBreachedPassword } from "./breached-password";

const suffixOf = (pw: string) => crypto.createHash("sha1").update(pw).digest("hex").toUpperCase().slice(5);

function fakeFetch(body: string, ok = true) {
  return vi.fn(async (_url: string) => new Response(body, { status: ok ? 200 : 503 })) as unknown as typeof fetch;
}

describe("breached password check", () => {
  it("flags a password whose hash suffix is in the range response", async () => {
    const f = fakeFetch(`0000000000000000000000000000000000A:0\n${suffixOf("hunter2")}:17043\n`);
    expect(await isBreachedPassword("hunter2", f)).toBe(true);
  });

  it("sends only the 5-character hash prefix", async () => {
    const f = fakeFetch("");
    await isBreachedPassword("correct horse battery staple", f);
    const url = String((f as unknown as { mock: { calls: string[][] } }).mock.calls[0]![0]);
    const prefix = crypto.createHash("sha1").update("correct horse battery staple").digest("hex").toUpperCase().slice(0, 5);
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${prefix}`);
  });

  it("ignores padding rows with a zero count", async () => {
    const f = fakeFetch(`${suffixOf("unique-Pass-9182")}:0\n`);
    expect(await isBreachedPassword("unique-Pass-9182", f)).toBe(false);
  });

  it("fails open when the service errors", async () => {
    expect(await isBreachedPassword("anything", fakeFetch("", false))).toBe(false);
    const boom = vi.fn(async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await isBreachedPassword("anything", boom)).toBe(false);
  });
});
