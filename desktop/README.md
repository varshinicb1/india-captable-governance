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
- `STAKETHREAD_URL` (point at another server) and `STAKETHREAD_POLL_MS` (alert poll interval, at least 5000, for
  testing alerts) work only in unpackaged dev runs. Installed builds always use the live site and 5 minutes.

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

## One-line installers

The main button on `/desktop` copies a one-line command instead of downloading a file:

- Windows (PowerShell): `irm https://stakethread.mldynamic.com/install/windows.ps1 | iex`
- Mac and Linux (Terminal): `curl -fsSL https://stakethread.mldynamic.com/install.sh | sh`

The scripts live in `src/lib/desktop/install-*.ts`, are served by `src/app/api/desktop-install/[os]` (short
addresses are rewrites in `next.config.ts`), and fetch the same release files as the download links. Each one
checks the SHA-512 from the release's `latest*.yml` before installing, installs for the current user only (no admin
prompt), and opens the app. Files fetched by PowerShell or curl are not marked as browser downloads, so Windows
SmartScreen and macOS Gatekeeper have no downloaded-file prompt to show; antivirus still scans them, and managed
(IT-locked) computers can still block unknown apps. Code signing (below) is what makes the plain download links
open without warnings too. Linux: AppImage in `~/.local/share/stakethread`, a menu entry and the `stakethread://`
handler. Mac: `Stakethread for firms.app` in `/Applications` (or `~/Applications`).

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

## Code signing (needs paid certificates and the company's identity check)

The workflow is ready: signing switches on by itself once these GitHub repository secrets exist
(Settings, Secrets and variables, Actions). Until then Windows builds are unsigned and Mac builds are ad-hoc signed.

| Platform | Today | To sign | Secrets |
| --- | --- | --- | --- |
| Windows | SmartScreen "Windows protected your PC" (More info, Run anyway). Auto-update works. | SSL.com OV code signing (USD 129 a year) + eSigner cloud signing (USD 20 a month for 20 signings; each release uses about 3). Organisation validation of M L Dynamic Solutions Pvt Ltd. SmartScreen reputation still builds up over the first downloads. Azure Artifact Signing is cheaper but only for organisations in the US, Canada, EU, UK and a few other countries, not India. | `ES_USERNAME`, `ES_PASSWORD`, `ES_TOTP_SECRET` (eSigner 2FA secret), `ES_CREDENTIAL_ID` if the account has more than one certificate |
| macOS | Ad-hoc signed: Control-click, Open the first time. **No Mac auto-update** (Squirrel.Mac needs a Developer ID). | Apple Developer Program, organisation, USD 99 a year (needs the company's free D-U-N-S number). Create a "Developer ID Application" certificate, export it as .p12, base64 it. Make an app-specific password at account.apple.com. | `MAC_CSC_LINK` (base64 .p12), `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Linux | No warnings. | Nothing needed. | |

Windows signing runs through `build/sign-win.js` (SSL.com CodeSignTool); it has not run against a real eSigner
account yet, so check the first signed build's log and the installer's Properties, Digital Signatures tab.
