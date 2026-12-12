// Captures screenshots of the installed "Stakethread for firms" desktop app for the PDF user guide.
// Runs on GitHub Actions Windows and Mac runners (.github/workflows/desktop-guide-shots.yml).
//
//   node capture.cjs <path to installed app executable> <output folder>
//
// It signs up a throwaway CA/CS firm account on the live site from inside the app (random password that never
// leaves the runner, @example.com address), adds the built-in sample clients, then walks through the main screens.
// Each step saves two pictures: <name>.png (the app window content) and <name>-screen.png (the whole desktop,
// so the real Windows/Mac window frame shows).
"use strict";

const { _electron } = require("playwright");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "https://stakethread.mldynamic.com";
const [exe, outDir] = process.argv.slice(2);
if (!exe || !outDir) throw new Error("usage: node capture.cjs <app exe> <out dir>");
fs.mkdirSync(outDir, { recursive: true });
const log = [];
const note = (m) => {
  console.log(m);
  log.push(m);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function screenShot(file) {
  try {
    if (process.platform === "win32") {
      execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "screen-win.ps1"), file], { stdio: "pipe" });
    } else if (process.platform === "darwin") {
      execFileSync("screencapture", ["-x", file], { stdio: "pipe" });
    }
  } catch (e) {
    note(`screen capture failed for ${path.basename(file)}: ${String(e.stderr || e.message).slice(0, 300)}`);
  }
}

async function main() {
  const app = await _electron.launch({ executablePath: exe, args: [], timeout: 90_000 });
  const page = await app.firstWindow({ timeout: 90_000 });
  const info = await app.evaluate(({ screen, app: a }) => ({
    work: screen.getPrimaryDisplay().workArea,
    size: screen.getPrimaryDisplay().size,
    scale: screen.getPrimaryDisplay().scaleFactor,
    version: a.getVersion(),
    appPath: a.getAppPath(),
  }));
  note(`display ${JSON.stringify(info)}`);
  const w = Math.min(1360, info.work.width - 40);
  const h = Math.min(860, info.work.height - 40);
  const setBounds = () =>
    app.evaluate(({ BrowserWindow }, b) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setBounds(b);
      win.show();
      win.focus();
      win.moveTop();
    }, { x: info.work.x + Math.round((info.work.width - w) / 2), y: info.work.y + Math.round((info.work.height - h) / 2), width: w, height: h });
  await setBounds();

  const shot = async (name, wait = 4000) => {
    await sleep(wait);
    await setBounds();
    await sleep(800);
    try {
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    } catch (e) {
      note(`page screenshot failed for ${name}: ${e.message}`);
    }
    screenShot(path.join(outDir, `${name}-screen.png`));
    note(`shot ${name} at ${page.url()}`);
  };

  await page.waitForLoadState("load").catch(() => {});
  await page.waitForURL(/\/auth/, { timeout: 60_000 }).catch(() => note(`first page was ${page.url()}`));
  await page.evaluate(() => localStorage.setItem("onboarding:tour-seen:v4", "1")).catch(() => {});
  await shot("01-sign-in", 6000);

  // Throwaway firm account, created the same way a real firm signs up.
  const tag = `${process.platform === "win32" ? "win" : "mac"}-${Date.now().toString(36)}`;
  const account = {
    email: `stakethread-guide-${tag}@example.com`,
    name: "Asha Menon",
    password: crypto.randomBytes(18).toString("base64url") + "!Aa9",
    accountType: "practice",
    organisationName: "Menon & Rao Associates",
    country: "IN",
    acceptTerms: true,
  };
  const reg = await page.evaluate(async (body) => {
    const r = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, text: (await r.text()).slice(0, 300) };
  }, account);
  note(`sign-up ${reg.status}${reg.status === 201 ? "" : " " + reg.text}`);
  for (let i = 0; i < 5; i++) {
    const r = await page.evaluate(async () => {
      const x = await fetch("/api/onboarding/sample", { method: "POST" });
      return { status: x.status, json: await x.json().catch(() => ({})) };
    });
    note(`sample ${r.status} ${r.json?.created?.name ?? ""}`);
    if (!r.json?.remaining) break;
  }

  await page.goto(`${BASE}/practice`).catch((e) => note(`goto practice: ${e.message}`));
  await page.evaluate(() => localStorage.setItem("onboarding:tour-seen:v4", "1")).catch(() => {});
  await page.reload().catch(() => {});
  await shot("02-dashboard", 9000);

  const tabs = [
    ["03-clients", "clients"],
    ["04-workload", "workload"],
    ["05-requests", "requests"],
    ["06-automations", "auto"],
    ["07-fees", "fees"],
    ["08-portals", "portals"],
    ["09-drafting", "draft"],
    ["10-certificates", "certs"],
    ["11-udin", "udin"],
  ];
  for (const [name, tab] of tabs) {
    await page.goto(`${BASE}/practice?tab=${tab}`).catch((e) => note(`goto ${tab}: ${e.message}`));
    await shot(name, 6000);
  }
  await page.goto(`${BASE}/calendar`).catch(() => {});
  await shot("12-calendar", 7000);

  // Dark mode (the theme switch in the app stores its choice in localStorage).
  await page.evaluate(() => localStorage.setItem("stakethread-theme", "dark")).catch(() => {});
  await page.goto(`${BASE}/practice`).catch(() => {});
  await shot("13-dashboard-dark", 8000);
  await page.goto(`${BASE}/practice?tab=clients`).catch(() => {});
  await shot("13b-clients-dark", 6000);
  await page.evaluate(() => localStorage.setItem("stakethread-theme", "light")).catch(() => {});

  // Offline screen: what the app shows when it opens with no internet. The site's service worker would otherwise
  // answer from its cache, so clear it first (as on a computer that has not loaded the site before).
  await app.evaluate(async ({ session }) => {
    const s = session.fromPartition("persist:stakethread-firm");
    await s.clearStorageData({ storages: ["serviceworkers", "cachestorage"] });
    await s.clearCache();
    // A proxy that refuses every connection: the page load fails exactly as it does with the network down.
    await s.setProxy({ proxyRules: "http://127.0.0.1:9" });
  });
  await page.goto(`${BASE}/practice?tab=clients`).catch(() => {});
  await page.waitForURL(/gate\.html/, { timeout: 20_000 }).catch(() => note(`offline: url is ${page.url()}`));
  await shot("14-offline", 3000);
  await app.evaluate(({ session }) => session.fromPartition("persist:stakethread-firm").setProxy({ mode: "direct" }));

  // The screen a company (non-firm) account sees. It is the app's own local screen.
  await app.evaluate(({ BrowserWindow, app: a }) => {
    BrowserWindow.getAllWindows()[0].loadFile(a.getAppPath() + "/src/gate.html", { query: { state: "not-firm" } });
  });
  await shot("15-not-firm", 3000);

  // Sign out so the account's session ends on this runner.
  await page.goto(`${BASE}/practice`).catch(() => {});
  await sleep(4000);
  const out = await page.evaluate(async () => (await fetch("/api/auth/logout", { method: "POST" })).status).catch(() => "n/a");
  note(`sign-out ${out}`);
  note(`account ${account.email}`);
  await app.close().catch(() => {});
  fs.writeFileSync(path.join(outDir, "capture-log.txt"), log.join("\n") + "\n");
}

main().catch((e) => {
  note(`FAILED: ${e.stack || e.message}`);
  fs.writeFileSync(path.join(outDir, "capture-log.txt"), log.join("\n") + "\n");
  process.exit(1);
});
