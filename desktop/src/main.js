// Stakethread for firms: a desktop shell around the live web app that shows only the CA/CS firm workspace.
// Data never lives in this app: it loads https://stakethread.mldynamic.com in a locked-down window, so the
// server's sign-in, permissions and tenant isolation apply exactly as on the web.
"use strict";

const path = require("node:path");
const fs = require("node:fs");
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
} = require("electron");
const policy = require("./policy");

const ORIGIN = policy.resolveOrigin(process.env.STAKETHREAD_URL, app.isPackaged);
const HOME_URL = ORIGIN + policy.HOME_PATH;
const SIGN_IN_URL = ORIGIN + policy.SIGN_IN_PATH;
const PARTITION = "persist:stakethread-firm";
const APP_ID = "com.mldynamic.stakethread.firm";
const PROTOCOL = "stakethread";
// Development builds may poll faster (STAKETHREAD_POLL_MS, at least 5 s) to test alerts; installed builds always use 5 minutes.
const POLL_MS = !app.isPackaged && Number(process.env.STAKETHREAD_POLL_MS) >= 5000 ? Number(process.env.STAKETHREAD_POLL_MS) : 5 * 60_000;
const UPDATE_EVERY_MS = 6 * 60 * 60_000;
const GATE_FILE = path.join(__dirname, "gate.html");
const ICON = path.join(__dirname, "..", "build", "icon.png");
const TRAY_ICON = path.join(__dirname, "..", "build", "tray.png");

/** @type {BrowserWindow | null} */
let win = null;
/** @type {Tray | null} */
let tray = null;
let quitting = false;
let gateState = "unknown";
let pendingAction = null; // { kind: "switch", organisationId } | { kind: "sign-out" }
let lastAppUrl = HOME_URL;
let pollTimer = null;
let firstPoll = true;
let unread = 0;
let switchTarget = null;
/** Counts main-frame navigations, so a check that finishes after the page has changed is dropped. */
let navSeq = 0;
/** Payment/e-sign popups that may move between https pages (see policy.isFlowPopup). */
const flowPopups = new WeakSet();

// ---------- small persisted state (window size, notifications already shown, tray hint) ----------

const statePath = () => path.join(app.getPath("userData"), "desktop-state.json");
let state = { bounds: null, seen: [], trayHintShown: false };

function loadState() {
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(statePath(), "utf8")) };
  } catch {
    /* first run */
  }
  if (!Array.isArray(state.seen)) state.seen = [];
}

function saveState() {
  try {
    state.seen = state.seen.slice(-500);
    fs.writeFileSync(statePath(), JSON.stringify(state));
  } catch {
    /* read-only profile: keep going */
  }
}

// ---------- single instance + deep links ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const link = policy.deepLinkFromArgv(argv);
    showWindow(link ? policy.deepLinkToUrl(link, ORIGIN) : null);
  });
}

// macOS delivers deep links here, possibly before the window exists.
let pendingDeepLink = policy.deepLinkFromArgv(process.argv);
app.on("open-url", (e, link) => {
  e.preventDefault();
  if (win) showWindow(policy.deepLinkToUrl(link, ORIGIN));
  else pendingDeepLink = link;
});

function registerProtocol() {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL);
  }
}

// ---------- window ----------

function showWindow(url) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (url) win.loadURL(url);
}

function loadGate(name, extra = {}) {
  if (!win) return;
  gateState = name;
  if (name !== "firm") stopPolling();
  win.loadFile(GATE_FILE, { query: { state: name, ...extra } });
}

function createWindow() {
  const b = state.bounds && typeof state.bounds.width === "number" ? state.bounds : { width: 1360, height: 860 };
  win = new BrowserWindow({
    ...b,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: "Stakethread for firms",
    icon: ICON,
    backgroundColor: "#ece9e2",
    autoHideMenuBar: process.platform !== "darwin",
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
    },
  });

  const startHidden = process.argv.includes("--hidden") || app.getLoginItemSettings().wasOpenedAsHidden;
  win.once("ready-to-show", () => {
    if (!startHidden) win.show();
  });

  const remember = () => {
    if (win && !win.isMinimized() && !win.isMaximized() && !win.isFullScreen()) {
      state.bounds = win.getBounds();
      saveState();
    }
  };
  win.on("resize", remember);
  win.on("move", remember);

  // Closing hides to the tray so deadline alerts keep coming. Quit from the tray or the menu.
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!state.trayHintShown && Notification.isSupported()) {
      state.trayHintShown = true;
      saveState();
      new Notification({
        title: "Stakethread is still running",
        body: "We'll tell you when a client deadline is close. Quit from the tray icon.",
        icon: ICON,
      }).show();
    }
  });

  const wc = win.webContents;
  let failedUrl = null;

  wc.on("did-start-navigation", (d) => {
    if (d.isMainFrame && !d.isSameDocument) {
      navSeq += 1;
      // Loading the offline screen must not clear the mark: the failed page's late "finish" event comes after it.
      if (d.url.startsWith(ORIGIN + "/")) failedUrl = null;
    }
  });

  wc.on("did-finish-load", () => {
    const url = wc.getURL();
    // A failed load still "finishes" (Chromium's error page): never run the sign-in check on it.
    if (!url.startsWith(ORIGIN + "/") || url === failedUrl) return;
    lastAppUrl = url;
    void afterAppPageLoad(url);
  });

  // The web app changes pages without a full load (client-side routing): apply the same rules there.
  wc.on("did-navigate-in-page", (_e, url, isMainFrame) => {
    if (!isMainFrame || !url.startsWith(ORIGIN + "/")) return;
    const v = policy.classifyNavigation(url, ORIGIN);
    if (v.action === "redirect") wc.loadURL(v.url);
    else if (v.action === "allow") lastAppUrl = url;
  });

  wc.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    // -3 is "aborted" (we cancelled it ourselves, e.g. a redirect). Anything else on the main frame: offline screen.
    if (!isMainFrame || code === -3) return;
    failedUrl = url || null;
    if (url && url.startsWith(ORIGIN)) lastAppUrl = url;
    loadGate("offline");
  });

  wc.on("page-title-updated", (e, title) => {
    e.preventDefault();
    win.setTitle(title && !title.startsWith("Stakethread") ? `${title} · Stakethread for firms` : "Stakethread for firms");
  });

  const first = pendingDeepLink ? policy.deepLinkToUrl(pendingDeepLink, ORIGIN) : HOME_URL;
  pendingDeepLink = null;
  win.loadURL(first || HOME_URL);
}

// ---------- the firm gate: only CA/CS practices use this app ----------

const ME_SCRIPT = `fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)`;
const NOTIFICATIONS_SCRIPT = `fetch("/api/notifications?limit=20", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)`;

class StalePage extends Error {}

async function runInPage(script) {
  if (!win || !win.webContents.getURL().startsWith(ORIGIN + "/")) throw new StalePage();
  const seq = navSeq;
  let result = null;
  try {
    result = await win.webContents.executeJavaScript(script, true);
  } catch {
    result = null;
  }
  // The window moved on (offline screen, another page) while the script ran: its answer is about a page that is gone.
  if (!win || seq !== navSeq) throw new StalePage();
  return result;
}

async function afterAppPageLoad(url) {
  try {
    await checkAppPage(url);
  } catch (err) {
    if (!(err instanceof StalePage)) throw err;
  }
}

async function checkAppPage(url) {
  // Actions started from a local screen run once we're back on the site, so they carry its cookies and origin.
  if (pendingAction) {
    const action = pendingAction;
    pendingAction = null;
    if (action.kind === "switch") {
      const id = JSON.stringify(action.organisationId);
      await runInPage(
        `fetch("/api/org/switch", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ organisationId: ${id} }) }).then((r) => r.ok).catch(() => false)`,
      );
      win.loadURL(HOME_URL);
      return;
    }
    if (action.kind === "sign-out") {
      await runInPage(`fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).then((r) => r.ok).catch(() => false)`);
      win.loadURL(SIGN_IN_URL + "?signedOut=1");
      return;
    }
  }

  const pathname = new URL(url).pathname;
  if (pathname === policy.SIGN_IN_PATH || pathname.startsWith(policy.SIGN_IN_PATH + "/")) {
    gateState = "signed-out";
    stopPolling();
    return;
  }
  const me = await runInPage(ME_SCRIPT);
  const gate = policy.firmGate(me);
  if (gate.state === "firm") {
    gateState = "firm";
    startPolling();
  } else if (gate.state === "switch") {
    stopPolling();
    pendingAction = null;
    switchTarget = gate.organisationId;
    loadGate("switch", { name: gate.name });
  } else if (gate.state === "not-firm") {
    stopPolling();
    loadGate("not-firm");
  } else {
    gateState = "signed-out";
    stopPolling();
  }
}

/** Which local screen is showing (offline, not-firm, switch), or null when the window shows the website. */
function currentGate() {
  if (!win) return null;
  const url = win.webContents.getURL();
  if (!url.startsWith("file:")) return null;
  return new URL(url).searchParams.get("state");
}

function fromLocalScreen(e) {
  const url = e.senderFrame ? e.senderFrame.url : "";
  return url.startsWith("file:") && decodeURIComponent(new URL(url).pathname).endsWith("/gate.html");
}

ipcMain.on("gate:retry", (e) => {
  // Trust the screen that is showing, not gateState: a late sign-in check must never disable "Try again".
  if (fromLocalScreen(e) && currentGate() === "offline") win.loadURL(lastAppUrl || HOME_URL);
});
ipcMain.on("gate:open-in-browser", (e) => {
  if (fromLocalScreen(e)) shell.openExternal(ORIGIN + "/");
});
ipcMain.on("gate:switch-to-firm", (e) => {
  if (!fromLocalScreen(e) || gateState !== "switch" || !switchTarget) return;
  pendingAction = { kind: "switch", organisationId: switchTarget };
  switchTarget = null;
  win.loadURL(HOME_URL);
});
ipcMain.on("gate:sign-out", (e) => {
  if (!fromLocalScreen(e)) return;
  pendingAction = { kind: "sign-out" };
  win.loadURL(HOME_URL);
});

// ---------- native deadline alerts ----------

function startPolling() {
  if (pollTimer) return;
  setTimeout(pollNotifications, 15_000);
  pollTimer = setInterval(pollNotifications, POLL_MS);
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  setUnread(0);
}

async function pollNotifications() {
  if (gateState !== "firm") return;
  const data = await runInPage(NOTIFICATIONS_SCRIPT).catch(() => null);
  if (!data || !Array.isArray(data.items)) return;
  setUnread(Number(data.unread) || 0);
  const seen = new Set(state.seen);
  const fresh = policy.pickNewNotifications(data.items, seen, { firstRun: firstPoll && state.seen.length === 0 });
  firstPoll = false;
  // Everything currently listed counts as seen, so a later poll never replays old items.
  for (const n of data.items) if (n && typeof n.id === "string" && !seen.has(n.id)) state.seen.push(n.id);
  saveState();
  if (!Notification.isSupported()) return;
  for (const n of fresh) {
    const note = new Notification({
      title: String(n.title || "Deadline").slice(0, 120),
      body: String(n.body || "").slice(0, 240),
      icon: ICON,
      urgency: n.severity === "late" ? "critical" : "normal",
    });
    const target = policy.notificationUrl(n, ORIGIN);
    note.on("click", () => showWindow(target));
    note.show();
  }
}

function setUnread(n) {
  unread = n;
  if (process.platform === "darwin" || process.platform === "linux") app.setBadgeCount(n);
  if (tray) tray.setToolTip(n > 0 ? `Stakethread for firms: ${n} unread` : "Stakethread for firms");
}

// ---------- tray and menus ----------

function go(pathname) {
  showWindow(ORIGIN + pathname);
}

function createTray() {
  const img = nativeImage.createFromPath(TRAY_ICON);
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }) : img);
  tray.setToolTip("Stakethread for firms");
  const loginSupported = process.platform === "win32" || process.platform === "darwin";
  const rebuild = () => {
    const items = [
      { label: "Open Stakethread", click: () => showWindow(null) },
      { type: "separator" },
      { label: "Clients", click: () => go("/practice") },
      { label: "Deadlines", click: () => go("/calendar") },
      { label: "Filings", click: () => go("/filings") },
      { label: "Client portals", click: () => go("/practice?tab=portals") },
      { type: "separator" },
      { label: "Check for updates", click: () => checkForUpdates(true) },
    ];
    if (loginSupported) {
      items.push({
        label: "Open at sign-in",
        type: "checkbox",
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, openAsHidden: true, args: ["--hidden"] });
          rebuild();
        },
      });
    }
    items.push({ type: "separator" }, { label: "Quit", click: () => quit() });
    tray.setContextMenu(Menu.buildFromTemplate(items));
  };
  rebuild();
  tray.on("click", () => showWindow(null));
}

function buildAppMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac ? [{ role: "appMenu" }] : []),
    {
      label: "File",
      submenu: [
        { label: "Open in browser", accelerator: "CmdOrCtrl+Shift+O", click: () => win && shell.openExternal(safeExternal(win.webContents.getURL())) },
        { type: "separator" },
        isMac ? { role: "close" } : { label: "Quit", accelerator: "Ctrl+Q", click: () => quit() },
      ],
    },
    { role: "editMenu" },
    {
      label: "Go",
      submenu: [
        { label: "Clients", accelerator: "CmdOrCtrl+1", click: () => go("/practice") },
        { label: "Deadlines", accelerator: "CmdOrCtrl+2", click: () => go("/calendar") },
        { label: "Filings", accelerator: "CmdOrCtrl+3", click: () => go("/filings") },
        { label: "Documents", accelerator: "CmdOrCtrl+4", click: () => go("/studio") },
        { label: "Templates", accelerator: "CmdOrCtrl+5", click: () => go("/templates") },
        { label: "Client portals", accelerator: "CmdOrCtrl+6", click: () => go("/practice?tab=portals") },
        { type: "separator" },
        { label: "Back", accelerator: isMac ? "Cmd+[" : "Alt+Left", click: () => win && win.webContents.navigationHistory.canGoBack() && win.webContents.navigationHistory.goBack() },
        { label: "Forward", accelerator: isMac ? "Cmd+]" : "Alt+Right", click: () => win && win.webContents.navigationHistory.canGoForward() && win.webContents.navigationHistory.goForward() },
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => win && win.webContents.reload() },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Help centre", click: () => go("/help") },
        { label: "Check for updates", click: () => checkForUpdates(true) },
        { label: `Version ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function safeExternal(url) {
  return typeof url === "string" && url.startsWith(ORIGIN + "/") ? url : ORIGIN + "/";
}

// ---------- navigation lock-down for every window and frame ----------

function guard(contents) {
  contents.on("will-attach-webview", (e) => e.preventDefault());

  const onNavigate = (e, url) => {
    if (e.isMainFrame === false) return; // frames (e.g. the Razorpay checkout) are not ours to steer
    if (flowPopups.has(contents)) {
      if (url.startsWith("https:")) return;
      e.preventDefault();
      return;
    }
    const v = policy.classifyNavigation(url, ORIGIN);
    if (v.action === "allow") return;
    e.preventDefault();
    if (v.action === "redirect") contents.loadURL(v.url);
    else if (v.action === "external") shell.openExternal(v.url);
  };
  contents.on("will-navigate", onNavigate);
  contents.on("will-redirect", onNavigate);

  contents.setWindowOpenHandler(({ url }) => {
    // Print previews and in-app PDF/Word previews open as blank or blob windows of our own site.
    if (url === "about:blank" || url.startsWith("blob:" + ORIGIN + "/")) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: ICON } };
    }
    if (policy.isFlowPopup(url)) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: ICON, width: 520, height: 760 } };
    }
    const v = policy.classifyNavigation(url, ORIGIN);
    if (v.action === "allow") {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: ICON, width: 1100, height: 800 } };
    }
    if (v.action === "external") shell.openExternal(v.url);
    if (v.action === "redirect") showWindow(v.url);
    return { action: "deny" };
  });

  contents.on("did-create-window", (child, details) => {
    if (policy.isFlowPopup(details.url)) flowPopups.add(child.webContents);
  });

  contents.on("context-menu", (_e, params) => {
    const items = [];
    for (const s of params.dictionarySuggestions.slice(0, 4)) {
      items.push({ label: s, click: () => contents.replaceMisspelling(s) });
    }
    if (items.length) items.push({ type: "separator" });
    if (params.linkURL) {
      const v = policy.classifyNavigation(params.linkURL, ORIGIN);
      if (v.action !== "block") items.push({ label: "Open link in browser", click: () => shell.openExternal(v.url || params.linkURL) });
      items.push({ label: "Copy link", click: () => require("electron").clipboard.writeText(params.linkURL) });
      items.push({ type: "separator" });
    }
    if (params.isEditable) items.push({ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" });
    else if (params.selectionText) items.push({ role: "copy" });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

function lockSession(ses) {
  ses.setUserAgent(`${ses.getUserAgent()} StakethreadDesktop/${app.getVersion()} (firm)`);
  const allowed = new Set(["notifications", "clipboard-sanitized-write", "fullscreen"]);
  const fromUs = (url) => typeof url === "string" && (url.startsWith(ORIGIN + "/") || url === ORIGIN);
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(allowed.has(permission) && fromUs(details.requestingUrl || wc.getURL()));
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => allowed.has(permission) && fromUs(requestingOrigin));

  ses.on("will-download", (_e, item) => {
    item.once("done", (_ev, result) => {
      if (result !== "completed" || !Notification.isSupported()) return;
      const file = item.getSavePath();
      const note = new Notification({ title: "Downloaded", body: path.basename(file), icon: ICON });
      note.on("click", () => shell.showItemInFolder(file));
      note.show();
    });
  });
}

// ---------- updates ----------

let updater = null;

function getUpdater() {
  if (!app.isPackaged) return null;
  if (updater) return updater;
  try {
    updater = require("electron-updater").autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on("error", () => {
      /* unsigned macOS builds cannot self-update; the next manual download fixes it */
    });
  } catch {
    updater = null;
  }
  return updater;
}

async function checkForUpdates(manual) {
  const u = getUpdater();
  if (!u) {
    if (manual) dialog.showMessageBox({ message: "Updates are checked only in installed builds.", buttons: ["OK"] });
    return;
  }
  try {
    const result = manual ? await u.checkForUpdates() : await u.checkForUpdatesAndNotify();
    if (manual) {
      const latest = result && result.updateInfo ? result.updateInfo.version : app.getVersion();
      const message =
        latest && latest !== app.getVersion()
          ? `Version ${latest} is downloading. It installs the next time you quit.`
          : `You're on the latest version (${app.getVersion()}).`;
      dialog.showMessageBox({ message, buttons: ["OK"] });
    }
  } catch (err) {
    if (manual) {
      dialog.showMessageBox({
        type: "warning",
        message: "Couldn't check for updates",
        detail: process.platform === "darwin" ? "Download the latest version from stakethread.mldynamic.com/desktop." : String(err && err.message ? err.message : err),
        buttons: ["OK"],
      });
    }
  }
}

// ---------- lifecycle ----------

function quit() {
  quitting = true;
  app.quit();
}

app.on("before-quit", () => {
  quitting = true;
});

app.on("web-contents-created", (_e, contents) => guard(contents));

app.whenReady().then(() => {
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
  loadState();
  registerProtocol();
  lockSession(session.fromPartition(PARTITION));
  buildAppMenu();
  createWindow();
  createTray();
  setTimeout(() => checkForUpdates(false), 20_000);
  setInterval(() => checkForUpdates(false), UPDATE_EVERY_MS);
});

app.on("activate", () => showWindow(null));

// Keep running in the tray on every platform until the person quits.
app.on("window-all-closed", () => {});
