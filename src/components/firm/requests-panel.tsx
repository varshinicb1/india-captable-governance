"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Bell, Check, Paperclip, Plus, RotateCcw, X } from "lucide-react";
import { Button, Card, Field, Modal, Select } from "@/components/ui/primitives";
import { api, fmtDate, StatusChip, todayIso, type DocRequest, type Overview } from "./shared";
import { RequestModal } from "./clients-panel";

type Filter = "active" | "review" | "late" | "done";

export function RequestsPanel({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>("active");
  const [client, setClient] = useState("all");
  const [newFor, setNewFor] = useState<string[] | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickId, setPickId] = useState("");
  const nameOf = useMemo(() => new Map(data.clients.map((c) => [c.id, c.name])), [data.clients]);
  const today = todayIso();

  const rows = data.requests.filter((r) => {
    if (client !== "all" && r.startupId !== client) return false;
    if (filter === "active") return r.status === "open" || r.status === "submitted";
    if (filter === "review") return r.status === "submitted";
    if (filter === "late") return r.status === "open" && r.dueDate < today;
    return r.status === "accepted" || r.status === "cancelled";
  });

  const act = async (r: DocRequest, action: "accept" | "reopen" | "cancel" | "remind") => {
    try {
      const res = await api<{ notified?: number }>(`/api/firm/${r.id}`, { method: "PATCH", body: JSON.stringify({ action }) });
      if (action === "remind") {
        toast.success(res.notified ? `Reminder sent to ${res.notified} person${res.notified === 1 ? "" : "s"} at ${nameOf.get(r.startupId)}.` : "Logged. Nobody from this client has a login yet, so invite them to get reminders.");
      }
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="inline-flex rounded-full p-0.5 bg-surface-subtle border border-line overflow-x-auto max-w-full" role="tablist">
          {(
            [
              ["active", "Open"],
              ["review", "To review"],
              ["late", "Overdue"],
              ["done", "Closed"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${filter === id ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="sm:w-64">
          <Select value={client} onChange={(e) => setClient(e.target.value)} aria-label="Client">
            <option value="all">All clients</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        {data.can.request && data.clients.length > 0 && (
          <Button className="sm:ml-auto" onClick={() => (client !== "all" ? setNewFor([client]) : setPickOpen(true))}>
            <Plus className="h-4 w-4" /> New request
          </Button>
        )}
      </div>

      <Card className="p-0 overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-fg-muted">
            {filter === "active" ? "Nothing outstanding. To ask several clients at once, select them on the Clients tab." : "Nothing here."}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-start gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip status={r.status} dueDate={r.dueDate} />
                    <span className="font-medium text-fg">{r.title}</span>
                  </div>
                  <p className="text-xs text-fg-muted">
                    {nameOf.get(r.startupId) ?? "Client"} · due {fmtDate(r.dueDate)} · asked by {r.createdBy.replace(/ \(.*\)$/, "")}
                    {r.remindersSent > 0 && ` · chased ${r.remindersSent}×`}
                  </p>
                  {r.details && <p className="text-[13px] text-fg-secondary whitespace-pre-line">{r.details}</p>}
                  {(r.responseNote || r.responseFileId) && (
                    <div className="mt-2 rounded-xl bg-surface-subtle px-3 py-2 text-[13px]">
                      <p className="text-xs text-fg-muted">
                        {r.respondedBy?.replace(/ \(.*\)$/, "")} replied {fmtDate(r.respondedAt)}
                      </p>
                      {r.responseNote && <p className="text-fg whitespace-pre-line">{r.responseNote}</p>}
                      {r.responseFileId && (
                        <a href={`/api/files/${r.responseFileId}/download`} className="inline-flex items-center gap-1 text-fg underline mt-1">
                          <Paperclip className="h-3.5 w-3.5" /> Open the file
                        </a>
                      )}
                    </div>
                  )}
                </div>
                {data.can.request && (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {r.status === "submitted" && (
                      <Button size="sm" onClick={() => act(r, "accept")}>
                        <Check className="h-4 w-4" /> Received
                      </Button>
                    )}
                    {r.status === "submitted" && (
                      <Button size="sm" variant="secondary" onClick={() => act(r, "reopen")}>
                        <RotateCcw className="h-4 w-4" /> Ask again
                      </Button>
                    )}
                    {r.status === "open" && (
                      <Button size="sm" variant="secondary" onClick={() => act(r, "remind")}>
                        <Bell className="h-4 w-4" /> Chase
                      </Button>
                    )}
                    {(r.status === "open" || r.status === "submitted") && (
                      <Button size="sm" variant="ghost" onClick={() => act(r, "cancel")} aria-label="Cancel request">
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                    {(r.status === "accepted" || r.status === "cancelled") && (
                      <Button size="sm" variant="ghost" onClick={() => act(r, "reopen")}>
                        Reopen
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={pickOpen} onOpenChange={setPickOpen} title="Which client?">
        <div className="space-y-4">
          <Field label="Client">
            <Select value={pickId} onChange={(e) => setPickId(e.target.value)}>
              <option value="">Choose a client</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end">
            <Button
              disabled={!pickId}
              onClick={() => {
                setPickOpen(false);
                setNewFor([pickId]);
              }}
            >
              Next
            </Button>
          </div>
        </div>
      </Modal>
      <RequestModal open={Boolean(newFor)} onClose={() => setNewFor(null)} ids={newFor ?? []} reload={reload} />
    </div>
  );
}
