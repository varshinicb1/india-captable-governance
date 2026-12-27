import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { doorFor } from "@/lib/books/door";
import { RetiredBooks } from "./retired-books";

const page = (door: ReturnType<typeof doorFor>) => renderToStaticMarkup(createElement(RetiredBooks, { title: "Earlier invoices", rows: [], capitalHref: "/capital/acme", door }));

describe("the old invoice and cash pages", () => {
  it("send a company with books to Books", () => {
    const html = page(doorFor({ slug: "acme", role: "staff", linked: true }));
    expect(html).toContain('href="/books/acme"');
    expect(html).toContain("Open Books");
  });
  it("offer to start books when there are none", () => {
    expect(page(doorFor({ slug: "acme", role: "owner", linked: false }))).toContain('href="/books/acme/connect"');
    expect(page(doorFor(null))).toContain("Start your books");
  });
  it("offer nothing to someone who can't start them", () => {
    expect(page(doorFor({ slug: "acme", role: "staff", linked: false }))).not.toContain("Start your books");
  });
  it("never say MyCA", () => {
    for (const door of [doorFor(null), doorFor({ slug: "acme", role: "owner", linked: false }), null]) expect(page(door)).not.toMatch(/>[^<]*MyCA/);
  });
});
