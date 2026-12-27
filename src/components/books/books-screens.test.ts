import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BooksOverview } from "@/lib/books/client";
import overview from "@/lib/books/contract/overview.json";
import { BooksNotReady, BooksOverviewScreen } from "./books-screens";

const access = { startupId: "s", slug: "acme", name: "Acme", role: "owner" as const, linked: true, linkedOn: "2026-12-01" };
const show = (over: Partial<BooksOverview>) => renderToStaticMarkup(createElement(BooksOverviewScreen, { access, books: { ...(overview as unknown as BooksOverview), ...over } }));

describe("Books overview", () => {
  it("shows the GST to pay, and hides the GST box when MyCA sends none", () => {
    expect(show({})).toContain('href="/books/acme/gst"');
    const none = show({ gst: null });
    expect(none).not.toContain('href="/books/acme/gst"');
    expect(none).not.toContain("Not worked out");
    expect(none).toContain("You owe");
  });
});

describe("when Books can't open", () => {
  const screen = (state: "two_step" | "refused" | "down") => renderToStaticMarkup(createElement(BooksNotReady, { access, state, notice: null, retryHref: "/books/acme/gst" }));
  it("sends the person to two-step sign-in, with the way back", () => {
    expect(screen("two_step")).toContain("Set up two-step sign-in to open Books");
    expect(screen("two_step")).toContain('href="/account?back=%2Fbooks%2Facme%2Fgst#two-step"');
  });
  it("says a refusal is a refusal, and only silence is 'not answering'", () => {
    expect(screen("refused")).toContain("refused");
    expect(screen("refused")).not.toContain("answering");
    expect(screen("down")).toContain("answering");
  });
  it("calls it Books, not MyCA", () => {
    for (const s of ["two_step", "refused", "down"] as const) expect(screen(s)).not.toContain("MyCA");
  });
});
