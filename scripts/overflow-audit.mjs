#!/usr/bin/env node
/**
 * Layout overflow audit.
 *
 * Opens every page at phone, tablet and desktop widths (light and dark) and fails if:
 *   - the page scrolls sideways (document wider than the window), or
 *   - any visible element pokes past the right/left edge of the window
 *     (unless it sits inside a deliberate horizontal scroller, e.g. a wide table), or
 *   - text is cut off by its own box without an ellipsis (clipped labels).
 *
 * Usage:
 *   BASE_URL=http://localhost:3000 node scripts/overflow-audit.mjs
 *   OVERFLOW_ROUTES=/,/pricing OVERFLOW_WIDTHS=320,390 node scripts/overflow-audit.mjs
 *   OVERFLOW_SCREENSHOTS=out/dir node scripts/overflow-audit.mjs   # also saves screenshots
 *
 * Signs in with the seeded demo operator (cs.lead@sutraledger.demo) so app pages are covered too.
 * Needs Playwright with Chromium (`npx playwright install chromium`).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = await import("playwright"));
}

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const EMAIL = process.env.AUDIT_EMAIL || "cs.lead@sutraledger.demo";
const PASSWORD = process.env.AUDIT_PASSWORD || "DemoSecure#2026";
const SHOTS = process.env.OVERFLOW_SCREENSHOTS || "";
const THEMES = (process.env.OVERFLOW_THEMES || "light,dark").split(",");

// Same list as src/lib/guides/paths.ts (a test keeps them equal).
const GUIDE_ROUTES = [
  "/guides/board-resolution-format",
  "/guides/board-resolution-format/allotment-of-shares",
  "/guides/board-resolution-format/esop-grant",
  "/guides/board-resolution-format/appointment-of-director",
  "/guides/board-resolution-format/bank-account-opening",
  "/guides/share-certificate-format-sh-1",
  "/guides/aoc-4-mgt-7-due-date",
  "/guides/mca-late-fee-calculator",
  "/guides/pas-3-return-of-allotment",
  "/guides/fc-gpr-foreign-investment",
  "/guides/mgt-14-special-resolution",
];
const PUBLIC_ROUTES = ["/", "/pricing", "/auth", "/contact", "/terms", "/privacy-policy", "/refund-policy", "/cookie-policy", "/shipping-policy", "/switch-from-pulley", "/desktop", "/partners", "/why-stakethread", ...GUIDE_ROUTES, "/this-page-does-not-exist"];
const APP_ROUTES = [
  "/dashboard",
  "/startups/{slug}",
  "/founder/{slug}",
  "/capital",
  "/capital/{slug}",
  "/capital/{slug}/certificates",
  "/onboarding",
  "/settings/roles",
  "/calendar",
  "/compliance",
  "/filings",
  "/finance",
  "/hr",
  "/invoices",
  "/contractors",
  "/boardroom",
  "/automations",
  "/audit",
  "/account",
  "/billing",
  "/import",
  "/letterhead",
  "/org",
  "/portal",
  "/studio",
  "/templates",
  "/templates?t=advisor-agreement",
  "/templates?t=br-allotment",
  "/templates?t=offer-letter",
  "/templates?t=term-sheet",
  "/settings/team",
  "/settings/security",
  "/partners/dashboard",
];

// 320 = iPhone SE (1st gen) / small Android, 360 = common Android, 390/430 = iPhone, 768/1024 = iPad,
// 667x375 / 932x430 = phones in landscape. 640 at 2x zoom ≈ a 1280 laptop at 200% browser zoom.
const VIEWPORTS = (process.env.OVERFLOW_WIDTHS || "320,360,390,430,640,768,1024,1280,1440,1920,667x375,932x430")
  .split(",")
  .map((v) => {
    const [w, h] = v.split("x").map(Number);
    return { width: w, height: h || (w < 700 ? 800 : 900) };
  });

const routes = (process.env.OVERFLOW_ROUTES ? process.env.OVERFLOW_ROUTES.split(",") : [...PUBLIC_ROUTES, ...APP_ROUTES]).map((r) => r.trim());

/** Runs inside the page. Returns human-readable problems. */
function inspect() {
  const vw = document.documentElement.clientWidth;
  const problems = [];
  const docW = document.documentElement.scrollWidth;
  if (docW > vw + 1) problems.push({ kind: "page-scrolls-sideways", detail: `${docW}px wide in a ${vw}px window` });

  const label = (el) => {
    const parts = [];
    let n = el;
    for (let i = 0; n && n.nodeType === 1 && i < 3; i++, n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      const cls = (n.getAttribute("class") || "").split(/\s+/).filter(Boolean).slice(0, 4).join(".");
      if (cls) s += "." + cls;
      parts.unshift(s);
    }
    const text = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 60);
    return `${parts.join(" > ")}${text ? ` "${text}"` : ""}`;
  };

  const visible = (el, r) => {
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false;
    if (cs.position === "fixed" && (r.right <= 0 || r.left >= vw)) return false; // off-canvas drawers
    return true;
  };

  /** Inside something that scrolls or clips sideways on purpose (tables, carousels, marquee rows)? */
  const contained = (el) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) {
        const r = n.getBoundingClientRect();
        if (r.right <= vw + 1 && r.left >= -1) return true;
      }
      if (n.closest("[data-overflow-ok]")) return true;
    }
    return false;
  };

  const all = document.body.querySelectorAll("*");
  const sticking = [];
  for (const el of all) {
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    if (el.closest("[data-overflow-ok], .sr-only, [aria-hidden='true'], script, style, noscript, template")) continue;
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    if ((r.right > vw + 1 || r.left < -1) && !contained(el)) sticking.push(el);
  }
  // Report only the outermost element of each offending branch.
  for (const el of sticking) {
    if (sticking.some((o) => o !== el && o.contains(el))) continue;
    const r = el.getBoundingClientRect();
    problems.push({ kind: "sticks-out", detail: `${label(el)} spans ${Math.round(r.left)}..${Math.round(r.right)} in ${vw}px` });
  }

  // Text cut off by its own box (no ellipsis) — e.g. a label inside a pill or a button that is too narrow.
  for (const el of all) {
    if (!el.childNodes.length) continue;
    const ownText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    const layoutBox = /(flex|grid)/.test(getComputedStyle(el).display);
    if (!ownText && !layoutBox) continue;
    if (el.closest("[data-overflow-ok], .sr-only, [aria-hidden='true'], textarea, input, select, option, script, style")) continue;
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none") continue;
    if (/(auto|scroll)/.test(cs.overflowX)) continue; // a deliberate sideways scroller
    const clipsX = /(hidden|clip)/.test(cs.overflowX);
    if (clipsX && el.scrollWidth > el.clientWidth + 2) {
      problems.push({ kind: "text-clipped", detail: `${label(el)} needs ${el.scrollWidth}px, has ${el.clientWidth}px` });
    } else if (!clipsX && cs.display !== "inline" && el.scrollWidth > el.clientWidth + 2 && cs.whiteSpace !== "nowrap" && !contained(el)) {
      problems.push({ kind: ownText ? "text-spills" : "children-spill", detail: `${label(el)} needs ${el.scrollWidth}px, has ${el.clientWidth}px` });
    }
  }
  return problems;
}

async function signIn(context) {
  const res = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: EMAIL, password: PASSWORD },
    headers: { origin: BASE },
  });
  if (!res.ok()) throw new Error(`Sign-in failed (${res.status()}): ${await res.text()}`);
}

async function main() {
  const browser = await chromium.launch();
  // Sign in once and share the session, so the sweep stays well under the sign-in rate limit.
  const loginCtx = await browser.newContext();
  await signIn(loginCtx);
  const storageState = await loginCtx.storageState();
  await loginCtx.close();
  const failures = [];
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });

  for (const theme of THEMES) {
    const context = await browser.newContext({ storageState, colorScheme: theme === "dark" ? "dark" : "light", reducedMotion: "reduce" });
    await context.addInitScript((t) => {
      try {
        localStorage.setItem("stakethread-theme", t);
      } catch {}
    }, theme);
    const page = await context.newPage();

    // Resolve a real company slug for company pages.
    let slug = process.env.AUDIT_SLUG || "";
    if (!slug && routes.some((r) => r.includes("{slug}"))) {
      await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
      slug = (await page.evaluate(() => document.querySelector('a[href^="/startups/"]')?.getAttribute("href")?.split("/")[2])) || "";
    }

    for (const raw of routes) {
      if (raw.includes("{slug}") && !slug) continue;
      const route = raw.replace("{slug}", slug);
      for (const vp of VIEWPORTS) {
        await page.setViewportSize(vp);
        try {
          await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
        } catch {
          await page.waitForLoadState("domcontentloaded").catch(() => {});
        }
        if (APP_ROUTES.includes(raw) && new URL(page.url()).pathname.startsWith("/auth")) {
          failures.push({ key: `${theme} ${route}`, problems: [{ kind: "signed-out", detail: "redirected to sign-in, page not checked" }] });
          continue;
        }
        await page.waitForTimeout(250);
        const problems = await page.evaluate(inspect);
        const key = `${theme} ${vp.width}x${vp.height} ${route}`;
        if (problems.length) {
          failures.push({ key, problems });
          if (process.env.OVERFLOW_VERBOSE) console.error(`\n✗ ${key}\n   ${problems.map((p) => `${p.kind}: ${p.detail}`).join("\n   ")}`);
        }
        if (SHOTS && (vp.width === 390 || vp.width === 1280 || vp.width === 320)) {
          const name = `${theme}-${vp.width}-${route.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png`;
          await page.screenshot({ path: join(SHOTS, name), fullPage: true }).catch(() => {});
        }
        process.stdout.write(problems.length ? "x" : ".");
      }
    }
    await context.close();
  }
  await browser.close();
  process.stdout.write("\n");

  if (!failures.length) {
    console.log(`No overflow on ${routes.length} pages × ${VIEWPORTS.length} sizes × ${THEMES.length} themes.`);
    return;
  }
  for (const f of failures) {
    console.log(`\n✗ ${f.key}`);
    for (const p of f.problems.slice(0, 12)) console.log(`   ${p.kind}: ${p.detail}`);
    if (f.problems.length > 12) console.log(`   …and ${f.problems.length - 12} more`);
  }
  console.log(`\n${failures.length} page/size combinations overflow.`);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
