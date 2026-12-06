"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Plus } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select } from "@/components/ui/primitives";
import { CERTIFICATE_TYPES, checkUdin, type UdinBody } from "@/lib/firm/udin";
import { api, fmtDate, todayIso, type Overview } from "./shared";
import { logGeneratedDocument } from "@/lib/audit/client";

export function UdinPanel({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const nameOf = useMemo(() => new Map(data.clients.map((c) => [c.id, c.name])), [data.clients]);
  const rows = data.udins.filter((u) => {
    const t = q.trim().toLowerCase();
    return !t || `${u.udin} ${u.certType} ${u.memberName} ${nameOf.get(u.startupId ?? "") ?? ""}`.toLowerCase().includes(t);
  });

  const exportCsv = async () => {
    const head = ["UDIN", "Body", "Certificate", "Issued on", "Signed by", "Membership no", "Client", "Description", "Status"];
    const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [head, ...data.udins.map((u) => [u.udin, u.body.toUpperCase(), u.certType, u.issuedOn, u.memberName, u.membershipNo, nameOf.get(u.startupId ?? "") ?? "", u.description, u.status])];
    const blob = new Blob([lines.map((l) => l.map((v) => cell(String(v))).join(",")).join("\n")], { type: "text/csv" });
    try {
      await logGeneratedDocument({ kind: "udin_log", title: `UDIN log ${todayIso()}`, format: "csv", content: blob });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export stopped.");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `udin-log-${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggle = async (id: string, revoke: boolean) => {
    try {
      await api(`/api/firm/${id}`, { method: "PATCH", body: JSON.stringify({ action: revoke ? "revoke" : "restore" }) });
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search UDIN, certificate, signer or client" className="sm:max-w-sm" aria-label="Search UDINs" />
        <div className="flex gap-2 sm:ml-auto">
          <Button variant="secondary" onClick={exportCsv} disabled={data.udins.length === 0}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          {data.can.udin && (
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Log a UDIN
            </Button>
          )}
        </div>
      </div>
      <Card className="p-0 overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-fg-muted">
            Log each UDIN you generate on the ICAI or ICSI portal, so every certificate the firm signs can be traced to a client and a partner.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-fg-muted border-b border-line">
                <th className="px-4 py-2.5 font-medium">UDIN</th>
                <th className="px-3 py-2.5 font-medium">Certificate</th>
                <th className="px-3 py-2.5 font-medium">Client</th>
                <th className="px-3 py-2.5 font-medium">Signed by</th>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={`border-b border-line last:border-0 ${u.status === "revoked" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 font-num">
                    {u.udin}
                    <span className="ml-2 text-xs text-fg-muted">{u.body.toUpperCase()}</span>
                    {u.status === "revoked" && <span className="ml-2 chip bg-surface-subtle text-fg-muted border-line">Revoked</span>}
                  </td>
                  <td className="px-3 py-3">
                    {u.certType}
                    {u.description && <span className="block text-xs text-fg-muted">{u.description}</span>}
                  </td>
                  <td className="px-3 py-3">{u.startupId ? (nameOf.get(u.startupId) ?? "—") : "—"}</td>
                  <td className="px-3 py-3">
                    {u.memberName}
                    {u.membershipNo && <span className="block text-xs text-fg-muted font-num">M. No. {u.membershipNo}</span>}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDate(u.issuedOn)}</td>
                  <td className="px-4 py-3 text-right">
                    {data.can.udin && (
                      <button type="button" className="text-xs text-fg-muted hover:text-fg cursor-pointer" onClick={() => toggle(u.id, u.status === "active")}>
                        {u.status === "active" ? "Mark revoked" : "Restore"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <UdinModal open={open} onClose={() => setOpen(false)} data={data} reload={reload} />
    </div>
  );
}

function UdinModal({ open, onClose, data, reload }: { open: boolean; onClose: () => void; data: Overview; reload: () => Promise<void> }) {
  const [f, setF] = useState({ udin: "", body: "icai" as UdinBody, certType: CERTIFICATE_TYPES[0] as string, issuedOn: todayIso(), memberName: "", membershipNo: "", description: "", startupId: "" });
  const [saving, setSaving] = useState(false);
  const check = f.udin ? checkUdin(f.udin, f.body, f.membershipNo) : null;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const save = async () => {
    setSaving(true);
    try {
      await api("/api/firm", { method: "POST", body: JSON.stringify({ action: "udin", ...f, startupId: f.startupId || null }) });
      toast.success("UDIN logged.");
      setF((s) => ({ ...s, udin: "", description: "" }));
      onClose();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Log a UDIN" description="We check its shape. The ICAI or ICSI portal stays the record of truth.">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Institute">
          <Select value={f.body} onChange={set("body")}>
            <option value="icai">ICAI (chartered accountant)</option>
            <option value="icsi">ICSI (company secretary)</option>
            <option value="icmai">ICMAI (cost accountant)</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Membership number">
          <Input value={f.membershipNo} onChange={set("membershipNo")} inputMode="numeric" maxLength={10} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="UDIN" hint={check && !check.ok ? (check.problem ?? undefined) : undefined}>
            <Input value={f.udin} onChange={set("udin")} className="font-num uppercase" maxLength={30} aria-invalid={check ? !check.ok : undefined} />
          </Field>
        </div>
        <Field label="Certificate">
          <Select value={f.certType} onChange={set("certType")}>
            {CERTIFICATE_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="Signed on">
          <Input type="date" value={f.issuedOn} max={todayIso()} onChange={set("issuedOn")} />
        </Field>
        <Field label="Signed by">
          <Input value={f.memberName} onChange={set("memberName")} maxLength={120} />
        </Field>
        <Field label="Client (optional)">
          <Select value={f.startupId} onChange={set("startupId")}>
            <option value="">Not for a client company</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Note (optional)">
            <Input value={f.description} onChange={set("description")} maxLength={500} placeholder="Net worth as on 31 March 2026 for bank" />
          </Field>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || !check?.ok || f.memberName.trim().length < 2}>
          {saving ? "Saving…" : "Log UDIN"}
        </Button>
      </div>
    </Modal>
  );
}
