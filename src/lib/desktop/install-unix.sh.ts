// The Mac and Linux one-line installer, served at /install.sh (src/app/install.sh/route.ts).
// People run:  curl -fsSL https://stakethread.mldynamic.com/install.sh | sh
// Mac: puts "Stakethread for firms.app" in /Applications (or ~/Applications) from the release zip.
// Linux: puts the AppImage in ~/.local/share/stakethread, adds a menu entry and the stakethread:// link handler.
// Every download is checked against the SHA-512 in the release's latest-*.yml. POSIX sh only.
// No backticks or "${" in here: this is a JS template.
export const UNIX_INSTALLER = String.raw`#!/bin/sh
# Stakethread for firms: desktop app installer for CA and CS firms (macOS 12+, 64-bit Linux).
# Run in Terminal:  curl -fsSL https://stakethread.mldynamic.com/install.sh | sh
# What it does: downloads the latest app from GitHub Releases, checks its SHA-512 and installs it for you.
# Source: https://stakethread.mldynamic.com/desktop
set -eu

BASE="https://github.com/varshinicb1/india-captable-governance/releases/latest/download"
APP_NAME="Stakethread for firms"

say() { printf '%s\n' "$*"; }
fail() { printf 'Stakethread installer: %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "curl is needed."
TMP=$(mktemp -d 2>/dev/null || mktemp -d -t stakethread)
trap 'rm -rf "$TMP"' EXIT INT TERM

field() { sed -n "s/^$1:[[:space:]]*//p" "$TMP/latest.yml" | head -n 1 | tr -d "'\"\r"; }

sha512_b64() {
  if command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha512 -binary "$1" | openssl base64 -A
  elif command -v sha512sum >/dev/null 2>&1 && command -v xxd >/dev/null 2>&1; then
    sha512sum "$1" | cut -d' ' -f1 | xxd -r -p | base64 | tr -d '\n'
  else
    fail "openssl is needed to check the download."
  fi
}

fetch_release() {
  curl -fsSL "$BASE/$1" -o "$TMP/latest.yml" || fail "could not reach GitHub Releases. Check the internet connection and try again."
  VERSION=$(field version)
  FILE=$(field path)
  EXPECTED=$(field sha512)
  [ -n "$FILE" ] && [ -n "$EXPECTED" ] || fail "could not read the latest release."
  case "$FILE" in *[!A-Za-z0-9._-]*|.*) fail "the release lists an unexpected file name, so nothing was installed." ;; esac
  say "Downloading $APP_NAME $VERSION..."
  curl -fL --progress-bar "$BASE/$FILE" -o "$TMP/$FILE" || fail "the download failed. Try again."
  [ "$(sha512_b64 "$TMP/$FILE")" = "$EXPECTED" ] || fail "the download did not match the published checksum, so nothing was installed."
  say "Checksum OK."
}

install_mac() {
  fetch_release latest-mac.yml
  DEST="/Applications"
  [ -w "$DEST" ] || DEST="$HOME/Applications"
  mkdir -p "$DEST"
  osascript -e "quit app \"$APP_NAME\"" >/dev/null 2>&1 || true
  rm -rf "$DEST/$APP_NAME.app"
  ditto -x -k "$TMP/$FILE" "$DEST"
  say "Installed in $DEST. Opening it now."
  open "$DEST/$APP_NAME.app" || true
  say "To update later, run this same command again."
}

install_linux() {
  [ "$(uname -m)" = "x86_64" ] || fail "the Linux app is for 64-bit Intel/AMD (x86_64) computers."
  fetch_release latest-linux.yml
  DIR="$HOME/.local/share/stakethread"
  BIN="$DIR/Stakethread-Firms.AppImage"
  mkdir -p "$DIR" "$HOME/.local/share/applications"
  pkill -f "$BIN" >/dev/null 2>&1 || true
  mv -f "$TMP/$FILE" "$BIN"
  chmod +x "$BIN"
  curl -fsSL "https://stakethread.mldynamic.com/icons/icon-512.png" -o "$DIR/icon.png" 2>/dev/null || true
  cat > "$HOME/.local/share/applications/stakethread-firms.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Clients, deadlines and filings for CA and CS firms
Exec="$BIN" %U
Icon=$DIR/icon.png
Terminal=false
Categories=Office;
MimeType=x-scheme-handler/stakethread;
StartupWMClass=$APP_NAME
DESKTOP
  update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
  xdg-mime default stakethread-firms.desktop x-scheme-handler/stakethread >/dev/null 2>&1 || true
  if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
    say "Note: AppImages need libfuse2. On Ubuntu or Debian: sudo apt install libfuse2 (or libfuse2t64 on Ubuntu 24.04)."
  fi
  say "Installed. Open $APP_NAME from your applications menu. It updates itself."
  if [ -n "$(printenv DISPLAY)$(printenv WAYLAND_DISPLAY)" ]; then (nohup "$BIN" >/dev/null 2>&1 &) || true; fi
}

case "$(uname -s)" in
  Darwin) install_mac ;;
  Linux) install_linux ;;
  *) fail "this installer is for Mac and Linux. On Windows, open PowerShell and run: irm https://stakethread.mldynamic.com/install/windows.ps1 | iex" ;;
esac
`;
