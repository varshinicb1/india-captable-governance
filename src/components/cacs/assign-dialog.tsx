"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";

export interface CompanyTask {
  id: string;
  deadlineId: string | null;
  source: "calendar" | "request";
  title: string;
  dueDate: string | null;
  mode: "platform" | "invite" | "hire";
  status: string;
  assigneeName: string;
  inviteEmail: string | null;
  inviteName: string;
  note: string;
  firmNote: string;
}

export interface CompanyTasksPayload {
  companyId: string;
  tasks: CompanyTask[];
  firms: Array<{ firmId: string; name: string }>;
}

type Route = "firm" | "email" | "hire";

/**
 * Assign one compliance item (or a new request) to a CA/CS. Three paths, as in the spec: your CA/CS already on
 * Stakethread, your CA/CS by email (on Stakethread or invited to join free), or "Hire a CA/CS" from our team.
 */
export default function AssignDialog({
  open,
  onOpenChange,
  companyId,
  item,
  firms,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  companyId: string;
  /** A calendar item, or null to ask for something not on the calendar. */
  item: { id: string; title: string; dueDate: string } | null;
  firms: CompanyTasksPayload["firms"];
  onDone: () => void;
}) {
  const [route, setRoute] = useState<Route>(firms.length ? "firm" : "email");
  const [firmId, setFirmId] = useState(firms[0]?.firmId ?? "");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/cacs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "assign",
          company: companyId,
          deadlineId: item?.id ?? null,
          title: item ? undefined : title,
          dueDate: item ? undefined : dueDate || null,
          route,
          firmId: route === "firm" ? firmId : undefined,
          email: route === "email" ? email : undefined,
          name,
          note,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; outcome?: string; link?: string | null; task?: { assigneeName?: string } };
      if (!res.ok) throw new Error(body.error || "Couldn't assign this.");
      if (body.outcome === "invite_link" && body.link) {
        setLink(body.link);
        onDone();
        return;
      }
      toast.success(
        body.outcome === "assigned"
          ? `Sent to ${body.task?.assigneeName || "your CA/CS"}'s task list.`
          : body.outcome === "invited"
            ? `Invite emailed to ${email}. They join free to work on it.`
            : "Request sent. Our team will match you with a CA/CS and confirm the fee before any work starts.",
      );
      onDone();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't assign this.");
    } finally {
      setBusy(false);
    }
  };

  const valid =
    (item || title.trim().length >= 3) &&
    (route === "hire" || (route === "firm" && firmId) || (route === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())));

  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) setLink(null);
        onOpenChange(v);
      }}
      title={item ? `Assign ${item.title}` : "Ask a CA/CS for a compliance"}
      description={item ? `Due ${item.dueDate}. Your CA/CS sees only the tasks you assign, never the rest of your company.` : "For anything that isn't on your calendar yet."}
    >
      {link ? (
        <div className="space-y-3">
          <p className="text-sm text-fg-secondary">Email isn&apos;t set up yet, so send this private link to your CA/CS yourself. It works once, for 30 days.</p>
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" className="font-mono text-xs" />
          <div className="flex justify-end">
            <Button
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => toast.success("Link copied."));
              }}
            >
              Copy link
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!item && (
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <Field label="What do you need?">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Increase in authorised capital (SH-7)" maxLength={200} />
              </Field>
              <Field label="Needed by (optional)">
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-fg-secondary mb-1.5">Who should do it?</legend>
            {firms.length > 0 && (
              <RouteOption checked={route === "firm"} onSelect={() => setRoute("firm")} title="Our CA/CS on Stakethread" text="Goes straight to their task list." />
            )}
            <RouteOption
              checked={route === "email"}
              onSelect={() => setRoute("email")}
              title={firms.length ? "Another CA/CS, by email" : "Our CA/CS, by email"}
              text="If they're on Stakethread it lands in their list; if not, they get an invite and join free."
            />
            <RouteOption checked={route === "hire"} onSelect={() => setRoute("hire")} title="We don't have a CA/CS" text="Our team finds one for you. Their fee is agreed with you before work starts." />
          </fieldset>

          {route === "firm" && firms.length > 1 && (
            <Field label="CA/CS firm">
              <Select value={firmId} onChange={(e) => setFirmId(e.target.value)}>
                {firms.map((f) => (
                  <option key={f.firmId} value={f.firmId}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {route === "email" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Their email">
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cs@firm.in" autoComplete="off" />
              </Field>
              <Field label="Their name (optional)">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Rao & Associates" maxLength={120} />
              </Field>
            </div>
          )}
          <Field label="Note (optional)">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Board meeting is on the 12th; papers are in the vault." />
          </Field>
          <div className="flex justify-end">
            <Button onClick={() => void submit()} disabled={!valid || busy}>
              {busy ? "Sending…" : route === "hire" ? "Ask Stakethread to find a CA/CS" : "Assign"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function RouteOption({ checked, onSelect, title, text }: { checked: boolean; onSelect: () => void; title: string; text: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 cursor-pointer transition-colors ${checked ? "border-accent bg-surface-subtle" : "border-line hover:bg-surface-subtle"}`}>
      <input type="radio" className="mt-1 accent-[var(--color-accent)]" checked={checked} onChange={onSelect} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-fg">{title}</span>
        <span className="block text-xs text-fg-muted">{text}</span>
      </span>
    </label>
  );
}
