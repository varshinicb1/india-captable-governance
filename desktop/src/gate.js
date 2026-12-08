// Local screens shown by the firm desktop app instead of the website: offline, not a firm, switch to firm.
"use strict";

(function () {
  const api = window.stakethreadDesktop;
  const params = new URLSearchParams(location.search);
  const state = params.get("state") || "offline";
  const name = (params.get("name") || "your firm").slice(0, 80);

  const screens = {
    offline: {
      title: "You're offline",
      body: "Stakethread needs the internet to load your clients. Your deadlines are safe. We'll try again as soon as you're back.",
      primary: ["Try again", () => api.retry()],
      secondary: null,
    },
    "not-firm": {
      title: "This app is for CA and CS firms",
      body: "Your account works in a company, not a firm. Keep using Stakethread in your browser, or sign in with your firm account here.",
      primary: ["Open Stakethread in the browser", () => api.openInBrowser()],
      secondary: ["Sign in with another account", () => api.signOut()],
    },
    switch: {
      title: "Open " + name + "?",
      body: "You're working in a company right now. This app shows your firm's clients, deadlines and requests.",
      primary: ["Open " + name, () => api.switchToFirm()],
      secondary: ["Sign in with another account", () => api.signOut()],
    },
  };

  const s = screens[state] || screens.offline;
  document.getElementById("title").textContent = s.title;
  document.getElementById("body").textContent = s.body;
  const primary = document.getElementById("primary");
  primary.textContent = s.primary[0];
  primary.hidden = false;
  primary.addEventListener("click", s.primary[1]);
  if (s.secondary) {
    const secondary = document.getElementById("secondary");
    secondary.textContent = s.secondary[0];
    secondary.hidden = false;
    secondary.addEventListener("click", s.secondary[1]);
  }
  document.title = s.title + " · Stakethread";

  if (state === "offline") {
    window.addEventListener("online", () => api.retry());
    // Also retry quietly every 30 seconds (the online event is not reliable on every OS).
    setInterval(() => {
      if (navigator.onLine) api.retry();
    }, 30000);
  }
})();
