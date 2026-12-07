// Runs in a sandboxed, context-isolated preload. The website gets only a read-only "this is the desktop app"
// marker. The app's own local screens (file: pages) also get the few buttons they need; the main process
// checks the sender again before acting on any of them.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const isLocalScreen = location.protocol === "file:";

const api = { isDesktop: true, kind: "firm" };

if (isLocalScreen) {
  Object.assign(api, {
    retry: () => ipcRenderer.send("gate:retry"),
    openInBrowser: () => ipcRenderer.send("gate:open-in-browser"),
    switchToFirm: () => ipcRenderer.send("gate:switch-to-firm"),
    signOut: () => ipcRenderer.send("gate:sign-out"),
  });
}

contextBridge.exposeInMainWorld("stakethreadDesktop", Object.freeze(api));
