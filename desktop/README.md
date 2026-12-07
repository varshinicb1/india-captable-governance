# Stakethread for firms (desktop app)

A desktop app for CA and CS firms, for Windows, macOS and Linux. It is a locked-down
[Electron](https://www.electronjs.org/) window around the live site, https://stakethread.mldynamic.com, that
shows only the firm workspace. No client data is stored in the app: sign-in, permissions, tenant isolation
and the audit trail are the server's, exactly as on the web.

Download page: https://stakethread.mldynamic.com/desktop (`src/app/desktop/page.tsx`).

## What it does

| | |
| --- | --- |
| Firm only | Opens at `/practice`. After each full page load it asks `/api/auth/me`: a firm account carries on; someone whose active workspace is a company but who also belongs to a firm gets "Open <firm>?" (calls `/api/org/switch` only when they press it); anyone else gets "This app is for CA and CS firms" with a link to the browser. Founder "Today" (`/dashboard`) goes to `/practice`. |
| Deadline alerts | Every 5 minutes, while signed in as a firm, it reads `/api/notifications` (which also runs the reminder sweep) and shows native notifications for new unread items, overdue first, at most 3 at a time. The first run shows only overdue/due items. Click opens the item. Badge count on macOS/Linux, tray tooltip everywhere. |
| Tray | Closing the window hides it to the tray so alerts keep coming. Tray menu: Clients, Deadlines, Filings, Client portals, Check for updates, Open at sign-in (Windows/macOS), Quit. |
| Shortcuts | Ctrl/Cmd+1 Clients, +2 Deadlines, +3 Filings, +4 Documents, +5 Templates, +6 Client portals; Back/Forward/Reload; Ctrl/Cmd+Shift+O opens the current page in the browser. |
| Deep links | `stakethread://calendar`, `stakethread://open/practice?tab=portals`. Only the path is used, always on our origin (`src/policy.js`). |
| Updates | `electron-updater` reads `latest*.yml` from the newest GitHub Release, downloads in the background and installs on quit. |
| Offline | A local "You're offline" screen that retries when the network is back. |

## Security model

- `contextIsolation`, `sandbox`, no `nodeIntegration`, no `<webview>`. The website sees only
  `window.stakethreadDesktop = { isDesktop: true, kind: "firm" }`. The buttons on the app's own local screens go
  through IPC, and the main process checks the sender is `gate.html` before acting.
- The main window never leaves the origin. Other sites, marketing pages and `mailto:` open in the default
  browser; `file:`, `javascript:` and custom schemes are blocked (`classifyNavigation` in `src/policy.js`,
  tested in `test/policy.test.js`). Razorpay and Leegality popups may move between https pages (bank 3-D Secure).
- Only `notifications`, `clipboard-sanitized-write` and `fullscreen` permissions are granted, and only to our origin.
- The User-Agent ends with `StakethreadDesktop/<version> (firm)`. The web app uses it (`isDesktopApp()` in
  `src/lib/pwa/push-client.ts`) to hide "Install app" and explain that web push is replaced by the app's own alerts.
- `STAKETHREAD_URL` (point at another server) works only in unpackaged dev runs.

Known limits: Google sign-in opens in the browser (Google blocks embedded sign-in windows), so firm users sign in
with email and password (plus 2FA) in the app. Nothing works offline beyond the retry screen.

## Develop

```bash
cd desktop
npm install
npm test               # policy unit tests (node --test)
npm run check          # syntax check
npm start              # against the live site
npm run dev            # against http://localhost:3000 (run `npm run dev` at the repo root first)
npx electron-builder --linux --publish never   # local Linux build into dist/
```

## Build and release

`.github/workflows/desktop.yml`:

- Pull requests touching `desktop/`: tests + Windows, macOS and Linux installers as run artifacts (7 days).
- Push to `main` touching `desktop/`: the same, then a GitHub Release `v<version>` if the tag is new.
- To ship an update: bump `version` in `desktop/package.json` and merge. Installed apps update themselves
  (Windows, Linux) or the person downloads the new one (Mac, until notarised).

File names are fixed (no version), so the download page links to
`https://github.com/varshinicb1/india-captable-governance/releases/latest/download/<file>`.
**If the repository goes private, those links and auto-update stop working for customers.** Before that,
publish releases somewhere public (for example a small public `stakethread-desktop` releases repository, or an
R2 bucket with electron-builder's `generic` provider) and change `DESKTOP_RELEASE_BASE` in
`src/lib/desktop/downloads.ts` and `publish` in `electron-builder.yml`.

## Code signing (needs certificates; not free)

The builds are unsigned today. They work, with these warnings:

| Platform | Without signing | What fixes it |
| --- | --- | --- |
| Windows | SmartScreen "Windows protected your PC" (More info, Run anyway). Auto-update works. | An OV or EV code-signing certificate (roughly USD 200-500 a year), or Azure Artifact Signing, formerly Trusted Signing (about USD 10 a month, but limited to organisations in a few countries such as the US, Canada, EU and UK when last checked, so probably not open to an Indian company yet; confirm on https://azure.microsoft.com/en-us/pricing/details/artifact-signing/). Add `CSC_LINK` + `CSC_KEY_PASSWORD` secrets, or `azureSignOptions` in `electron-builder.yml`. |
| macOS | Gatekeeper blocks the first open (Control-click, Open). **Auto-update is off**: Squirrel.Mac refuses unsigned updates. | Apple Developer Program (USD 99 a year) for a Developer ID certificate + notarisation. Add `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` secrets and set `notarize: true` under `mac`. |
| Linux | No warnings. | Nothing needed. |

The workflow sets `CSC_IDENTITY_AUTO_DISCOVERY=false`; remove it when the secrets are added.
