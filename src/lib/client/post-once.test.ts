import { afterEach, describe, expect, it, vi } from "vitest";
import { postOnce } from "./post-once";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const keys = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => new Headers((c[1] as RequestInit).headers).get("idempotency-key"));
const stub = (answer: () => Promise<Response>) => {
  const f = vi.fn(answer);
  vi.stubGlobal("fetch", f);
  return f;
};

describe("Sending a form", () => {
  it("sends quick taps on the same form with one key", async () => {
    const f = stub(async () => Response.json({}));
    await Promise.all([postOnce("/a", { n: 1 }), postOnce("/a", { n: 1 }), postOnce("/a", { n: 1 })]);
    expect(new Set(keys(f)).size).toBe(1);
    expect(keys(f)[0]).toMatch(/^[\w-]{8,}$/);
  });
  it("gives a different form, or different details, another key", async () => {
    const f = stub(async () => Response.json({}));
    await Promise.all([postOnce("/a", { n: 2 }), postOnce("/b", { n: 2 }), postOnce("/a", { n: 3 })]);
    expect(new Set(keys(f)).size).toBe(3);
  });
  it("keeps the key for a retry when the network failed", async () => {
    let n = 0;
    const f = stub(async () => {
      if (++n === 1) throw new TypeError("network");
      return Response.json({});
    });
    await expect(postOnce("/a", { n: 4 })).rejects.toThrow();
    await postOnce("/a", { n: 4 });
    expect(new Set(keys(f)).size).toBe(1);
  });
  it("uses a new key when the same details are entered again later", async () => {
    vi.useFakeTimers();
    const f = stub(async () => Response.json({}));
    await postOnce("/a", { n: 5 });
    vi.advanceTimersByTime(5_000);
    await postOnce("/a", { n: 5 });
    expect(new Set(keys(f)).size).toBe(2);
  });
});
