"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRing, Download, Mail, MonitorSmartphone, Send } from "lucide-react";
import { Badge, Button, Select } from "@/components/ui/primitives";
import { cn } from "@/components/ui/primitives";
import { requestInstall } from "@/components/pwa/pwa-client";
import { disablePushOnThisDevice, enablePush, isDesktopApp, isStandalone, needsInstallForPush, pushEnabledOnThisDevice, pushSupported } from "@/lib/pwa/push-client";

interface Prefs {
  inApp: boolean;
  email: boolean;
  push: boolean;
  leadDays: number;
}
interface Channels {
  email: boolean;
  emailVerified: boolean;
  push: boolean;
  vapidPublicKey: string | null;
  devices: number;
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full border border-line transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
        checked ? "bg-action" : "bg-surface-subtle",
      )}
    >
      <span
        className={cn(
          "inline-block h-[20px] w-[20px] rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[20px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

function Row({ icon: Icon, title, detail, children }: { icon: typeof Mail; title: string; detail: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3.5 border-t border-line first:border-t-0 first:pt-0">
      <Icon className="h-4 w-4 mt-0.5 text-fg-muted shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-fg">{title}</p>
        <div className="text-[12.5px] text-fg-muted mt-0.5 leading-snug">{detail}</div>
      </div>
      <div className="shrink-0 flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Account → Notifications: which channels deadline and activity alerts use, and how early. */
export function NotificationSettings() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [channels, setChannels] = useState<Channels | null>(null);
  const [deviceOn, setDeviceOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [standalone] = useState(() => typeof window !== "undefined" && isStandalone());

  useEffect(() => {
    void fetch("/api/notifications/prefs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { prefs: Prefs; channels: Channels } | null) => {
        if (!j) return;
        setPrefs(j.prefs);
        setChannels(j.channels);
      });
    void pushEnabledOnThisDevice().then(setDeviceOn);
  }, []);

  const save = async (next: Prefs) => {
    const prev = prefs;
    setPrefs(next);
    const res = await fetch("/api/notifications/prefs", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => null);
    if (!res?.ok) {
      setPrefs(prev);
      toast.error("Couldn't save. Try again.");
    }
  };

  const toggleDevice = async (on: boolean) => {
    if (!channels?.vapidPublicKey) return;
    setBusy(true);
    try {
      if (on) {
        const r = await enablePush(channels.vapidPublicKey);
        if (!r.ok) toast.error(r.error);
        else {
          setDeviceOn(true);
          toast.success("Alerts will now pop up on this device.");
        }
      } else {
        await disablePushOnThisDevice();
        setDeviceOn(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    const res = await fetch("/api/notifications/test", { method: "POST" }).catch(() => null);
    if (res?.ok) window.dispatchEvent(new Event("notifications:refresh"));
    if (res?.ok) toast.success("Test alert sent. Check the bell, your inbox and this device.");
    else toast.error(res?.status === 429 ? "Try again in a minute." : "Couldn't send a test alert.");
  };

  if (!prefs || !channels) {
    return <div className="h-40 rounded-2xl bg-surface-subtle animate-pulse" aria-label="Loading notification settings" />;
  }

  const pushNote = isDesktopApp()
    ? "The desktop app shows deadline alerts on this computer while it runs, even with the window closed."
    : !channels.push
    ? "Not switched on for this site yet."
    : !pushSupported()
      ? "This browser can't receive push alerts."
      : needsInstallForPush()
        ? "On iPhone and iPad, install the app to your Home Screen first."
        : deviceOn
          ? "On for this device. Alerts arrive even when the app is closed."
          : "Get a pop-up on this computer or phone, even when the app is closed.";

  return (
    <div>
      <Row icon={BellRing} title="Pop-ups in the app" detail="A short pop-up when a new alert arrives while you're using the app. Alerts always stay in the bell.">
        <Toggle label="Pop-ups in the app" checked={prefs.inApp} onChange={(v) => void save({ ...prefs, inApp: v })} />
      </Row>

      <Row
        icon={Mail}
        title="Email"
        detail={
          !channels.email
            ? "Email sending isn't set up on this site yet. Your choice is saved for when it is."
            : !channels.emailVerified
              ? "Verify your email address to receive alerts by email."
              : "One email per batch of reminders, never one per item."
        }
      >
        {!channels.email && <Badge>Coming soon</Badge>}
        <Toggle label="Email alerts" checked={prefs.email} onChange={(v) => void save({ ...prefs, email: v })} />
      </Row>

      <Row icon={MonitorSmartphone} title="Push on this device" detail={pushNote}>
        <Toggle
          label="Push alerts on this device"
          checked={deviceOn && prefs.push}
          disabled={busy || !channels.push || !pushSupported() || needsInstallForPush()}
          onChange={(v) => {
            if (v && !prefs.push) void save({ ...prefs, push: true });
            void toggleDevice(v);
          }}
        />
      </Row>

      <Row icon={Send} title="Remind me" detail="First reminder before each filing deadline. You also get one the day before, and one if it goes overdue.">
        <div className="w-36">
          <Select
            aria-label="Days before a deadline"
            value={String(prefs.leadDays)}
            onChange={(e) => void save({ ...prefs, leadDays: Number(e.target.value) })}
            className="h-8 text-xs"
          >
            {[3, 7, 14, 30].map((d) => (
              <option key={d} value={d}>
                {d} days before
              </option>
            ))}
          </Select>
        </div>
      </Row>

      <div className="flex flex-wrap gap-2 pt-4 border-t border-line">
        <Button variant="secondary" type="button" onClick={() => void sendTest()}>
          <Send className="h-3.5 w-3.5" /> Send me a test alert
        </Button>
        {!standalone && (
          <Button variant="secondary" type="button" onClick={requestInstall}>
            <Download className="h-3.5 w-3.5" /> Install the app
          </Button>
        )}
      </div>
    </div>
  );
}
