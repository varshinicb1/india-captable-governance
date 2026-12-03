"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Inbox } from "lucide-react";
import { Badge, Button, Card, Textarea } from "@/components/ui/primitives";
import type { PortalRequest } from "@/lib/portal/requests";

const KIND_LABEL = { kyc: "KYC", exercise: "Exercise", transfer: "Transfer" } as const;
const STATUS_TONE = { submitted: "amber", approved: "emerald", rejected: "rose", cancelled: "neutral" } as const;
const NOTE_HINT = {
  exercise: "Payment instructions: bank account, IFSC and the amount. Record the exercise on the Capital page once paid.",
  transfer: "Board approval, ROFR notice to other holders, or why it can't go ahead.",
  kyc: "Approving copies PAN, address and residency into the register of members.",
} as const;

/** Company admins: requests from employees and investors, approve or reject with a note. */
export default function RequestInbox({ slug }: { slug: string }) {
  const [rows, setRows] = useState<PortalRequest[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const api = `/api/portal/${encodeURIComponent(slug)}/requests`;
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  useEffect(() => {
    let alive = true;
    fetch(`${api}?scope=all`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ requests: PortalRequest[] }>) : null))
      .then((j) => {
        if (alive && j) setRows(j.requests);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, version]);

  const decide = async (id: string, action: "approve" | "reject") => {
    setBusy(id);
    try {
      const res = await fetch(api, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action, note: notes[id] || undefined }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return void toast.error(body.error ?? "Could not update the request.");
      toast.success(action === "approve" ? "Approved. They've been notified." : "Marked as not approved. They've been notified.");
      load();
    } finally {
      setBusy(null);
    }
  };

  const open = rows?.filter((r) => r.status === "submitted") ?? [];
  const done = rows?.filter((r) => r.status !== "submitted").slice(0, 10) ?? [];
  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="section-title text-fg flex items-center gap-2">
          <Inbox className="h-5 w-5 text-fg-muted" /> Requests from employees and investors
        </h2>
        <p className="text-[13px] text-fg-muted">Exercises, transfers and KYC details sent from the portal.</p>
      </div>
      {rows === null ? (
        <div className="skeleton h-16 rounded-xl" />
      ) : open.length === 0 ? (
        <p className="text-[13px] text-fg-muted">Nothing waiting.</p>
      ) : (
        <ul className="space-y-3">
          {open.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-fg">{r.holder}</p>
                  <p className="text-[13px] text-fg-secondary">{r.summary}</p>
                  {r.payload?.kind === "kyc" && (
                    <p className="text-xs text-fg-muted">
                      PAN {r.payload.pan} · {r.payload.residentStatus === "resident" ? "Resident" : "Non-resident"}
                      {r.payload.dematAccount && ` · demat ${r.payload.dematAccount}`}
                      {r.payload.bankIfsc && ` · ${r.payload.bankIfsc} ${r.payload.bankAccount}`}
                    </p>
                  )}
                  {r.payload && "note" in r.payload && r.payload.note && <p className="text-xs text-fg-muted">“{r.payload.note}”</p>}
                  {r.payload && "reason" in r.payload && r.payload.reason && <p className="text-xs text-fg-muted">“{r.payload.reason}”</p>}
                </div>
                <Badge>{KIND_LABEL[r.kind]}</Badge>
              </div>
              <Textarea
                rows={2}
                placeholder={NOTE_HINT[r.kind]}
                value={notes[r.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                maxLength={1000}
              />
              <div className="flex gap-2">
                <Button size="sm" disabled={busy === r.id} onClick={() => void decide(r.id, "approve")}>
                  Approve
                </Button>
                <Button size="sm" variant="secondary" disabled={busy === r.id} onClick={() => void decide(r.id, "reject")}>
                  Not approved
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {done.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[13px]">
              <span className="min-w-0 truncate text-fg-secondary">
                <span className="text-fg">{r.holder}</span> · {r.summary}
              </span>
              <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
