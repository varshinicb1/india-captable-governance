import { describe, expect, it } from "vitest";
import { booksBack, twoStepHref } from "./two-step";

describe("the way back to Books", () => {
  it("survives the trip through the account page", () => {
    const back = new URL(twoStepHref("/books/acme/gst"), "http://localhost").searchParams.get("back")!;
    expect(booksBack(back)).toBe("/books/acme/gst");
  });
  it.each([undefined, "", "https://evil.test/books/acme", "//evil.test/books/a", "/books/../account", "/dashboard", "/books/acme?x=1", "/books//evil.test"])("ignores %s", (back) => {
    expect(booksBack(back)).toBeNull();
  });
});
