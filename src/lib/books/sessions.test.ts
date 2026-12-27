import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env: { BOOKS_SESSIONS?: unknown } = {};
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env }) }));
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

import { BooksSessions } from "../../../cloudflare/books-sessions";
import { dropSession, forgetSessions, heldSession, holdSession } from "./sessions";

/** One object per person, like Cloudflare's: every server that asks for the same name gets the same one. */
function cloudflare() {
  const objects = new Map<string, BooksSessions>();
  return {
    objects,
    getByName(name: string) {
      if (!objects.has(name)) objects.set(name, new BooksSessions({} as never, {} as never));
      return objects.get(name)!;
    },
  };
}
const kavya = { userId: "u1", company: "c1", role: "owner", mfa: false };
const session = (token: string) => ({ accessToken: token, businessId: "b1", expiresIn: 900 });
/** Another of Cloudflare's servers: the same code with nothing in its own memory. */
async function anotherServer() {
  vi.resetModules();
  return import("./sessions");
}

let cf: ReturnType<typeof cloudflare>;
beforeEach(async () => {
  vi.useFakeTimers();
  cf = cloudflare();
  env.BOOKS_SESSIONS = cf;
  await forgetSessions();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("one session for a person across Cloudflare's servers", () => {
  it("is used by a second server instead of opening another", async () => {
    await holdSession(kavya, session("t1"));
    const other = await anotherServer();
    expect(await other.heldSession(kavya)).toMatchObject({ accessToken: "t1", businessId: "b1" });
  });

  it("is never given to another person, company, role or two-step state", async () => {
    await holdSession(kavya, session("t1"));
    const other = await anotherServer();
    for (const who of [{ ...kavya, userId: "u2" }, { ...kavya, company: "c2" }, { ...kavya, role: "staff" }, { ...kavya, mfa: true }]) expect(await other.heldSession(who)).toBeNull();
  });

  it("ends a minute before MyCA ends it", async () => {
    await holdSession(kavya, session("t1"));
    vi.setSystemTime(Date.now() + 841_000);
    expect(await heldSession(kavya)).toBeNull();
    expect(await (await anotherServer()).heldSession(kavya)).toBeNull();
  });

  it("is dropped everywhere when access ends, and only for that company", async () => {
    await holdSession(kavya, session("t1"));
    await holdSession({ ...kavya, company: "c2" }, session("t2"));
    await forgetSessions("u1", "c1");
    const other = await anotherServer();
    expect(await other.heldSession(kavya)).toBeNull();
    expect(await other.heldSession({ ...kavya, company: "c2" })).toMatchObject({ accessToken: "t2" });
  });

  it("keeps the newer one when a slower server reports the old one ended", async () => {
    await holdSession(kavya, session("old"));
    const other = await anotherServer();
    await other.holdSession(kavya, session("new"));
    await dropSession(kavya, "old");
    expect(await heldSession(kavya)).toMatchObject({ accessToken: "new" });
  });

  it("lets go of what it holds two minutes after the last use, so nothing is kept running", async () => {
    await holdSession(kavya, session("t1"));
    expect(vi.getTimerCount()).toBe(1);
    await (await anotherServer()).heldSession(kavya);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(120_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("falls back to its own memory when the shared place is missing or fails", async () => {
    env.BOOKS_SESSIONS = undefined;
    await holdSession(kavya, session("t1"));
    expect(await heldSession(kavya)).toMatchObject({ accessToken: "t1" });
    env.BOOKS_SESSIONS = { getByName: () => ({ read: () => Promise.reject(new Error("down")), keep: () => Promise.reject(new Error("down")), forget: () => Promise.reject(new Error("down")) }) };
    await holdSession(kavya, session("t2"));
    expect(await heldSession(kavya)).toMatchObject({ accessToken: "t2" });
    expect(await heldSession({ ...kavya, company: "c9" })).toBeNull();
  });
});
