import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BooksOverview } from "@/lib/books/client";
import overview from "@/lib/books/contract/overview.json";
import { BooksOverviewScreen } from "./books-screens";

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
