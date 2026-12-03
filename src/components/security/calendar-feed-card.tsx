"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import { call, fmtDate, SecretBox } from "./shared";

/** Account page: subscribe to all compliance deadlines from Google, Outlook or Apple Calendar. */
export function CalendarFeedCard() {
  const [status, setStatus] = useState<{ active: boolean; lastUsedAt: string | null } | null>(null);
  const [link, setLink] = useState<{ url: string; webcal: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void call<{ active: boolean; lastUsedAt: string | null }>("/api/security/calendar-feed").then((r) => r.ok && setStatus(r.json));
  }, []);

  const create = async () => {
    setBusy(true);
    const r = await call<{ url: string; webcal: string }>("/api/security/calendar-feed", "POST");
    setBusy(false);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't create the link.");
    setLink(r.json);
    setStatus({ active: true, lastUsedAt: null });
  };
  const stop = async () => {
    setBusy(true);
    await call("/api/security/calendar-feed", "DELETE");
    setBusy(false);
    setLink(null);
    setStatus({ active: false, lastUsedAt: null });
    toast.success("Calendar link turned off.");
  };

  return (
    <div className="space-y-4">
      {link ? (
        <>
          <SecretBox value={link.url} note="This private link is shown once. Anyone who has it can see your deadlines, so don't share it." />
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-primary btn-sm" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(link.webcal)}`} target="_blank" rel="noreferrer">
              Add to Google Calendar
            </a>
            <a className="btn btn-secondary btn-sm" href={link.webcal}>
              Apple or Outlook
            </a>
          </div>
          <p className="text-xs text-fg-muted">
            Outlook on the web: Add calendar, then Subscribe from web, and paste the link. Calendars refresh every few hours.
          </p>
        </>
      ) : status?.active ? (
        <p className="text-[13px] text-fg-secondary">
          Your calendar link is on. Last fetched {fmtDate(status.lastUsedAt)}. Lost the link? Make a new one; the old one stops working.
        </p>
      ) : (
        <p className="text-[13px] text-fg-secondary">
          Every filing deadline for the companies you can see, in the calendar you already use, with reminders a week and a day before.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={status?.active ? "secondary" : "primary"} onClick={create} disabled={busy}>
          {status?.active ? <RefreshCw className="h-3.5 w-3.5" /> : <CalendarPlus className="h-3.5 w-3.5" />}
          {status?.active ? "Make a new link" : "Get calendar link"}
        </Button>
        {status?.active && (
          <Button variant="ghost" onClick={stop} disabled={busy}>
            Turn off
          </Button>
        )}
      </div>
    </div>
  );
}
