"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bell, CheckCircle2, ChevronDown, FileStack, Search, Send, UserCheck } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { ENGAGEMENT_ITEMS } from "@/lib/firm/workspace";
import { ClientNeeds, countLine, useClientBooks, type ClientBooks } from "./client-books";
import { addDays, api, REQUEST_PRESETS, todayIso, type Client, type Overview } from "./shared";

const CHUNK = 20;

export function ClientsPanel({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [who, setWho] = useState<string>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "assign" | "request" | "filings">(null);
  const [busy, setBusy] = useState<string | null>(null);
  const books = useClientBooks();

  const assignOf = useMemo(() => new Map(data.assignments.map((a) => [a.startupId, a])), [data.assignments]);
  const nameOf = useMemo(() => new Map(data.staff.map((s) => [s.userId, s.name])), [data.staff]);
  const doneOf = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of data.engagement) if (e.done) m.set(e.startupId, (m.get(e.startupId) ?? new Set()).add(e.itemKey));
    return m;
  }, [data.engagement]);
  const today = todayIso();
  const reqStats = useMemo(() => {
    const m = new Map<string, { open: number; late: number; review: number }>();
    for (const r of data.requests) {
      const s = m.get(r.startupId) ?? { open: 0, late: 0, review: 0 };
      if (r.status === "open") {
        s.open += 1;
        if (r.dueDate < today) s.late += 1;
      } else if (r.status === "submitted") s.review += 1;
      m.set(r.startupId, s);
    }
    return m;
  }, [data.requests, today]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return data.clients.filter((c) => {
      const a = assignOf.get(c.id);
      if (who === "me" && a?.leadUserId !== data.me.userId && a?.reviewerUserId !== data.me.userId) return false;
      if (who === "none" && a?.leadUserId) return false;
      if (who !== "all" && who !== "me" && who !== "none" && a?.leadUserId !== who) return false;
      return !term || `${c.name} ${c.cin} ${c.city} ${c.sector}`.toLowerCase().includes(term);
    });
  }, [data.clients, data.me.userId, assignOf, q, who]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allShown = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const chosen = data.clients.filter((c) => selected.has(c.id));

  const remindAll = async () => {
    const targets = data.requests.filter((r) => r.status === "open" && selected.has(r.startupId));
    if (targets.length === 0) return toast.message("No open requests on the selected clients.");
    setBusy(`Chasing 0 of ${targets.length}`);
    let ok = 0;
    for (const [i, r] of targets.entries()) {
      setBusy(`Chasing ${i + 1} of ${targets.length}`);
      try {
        await api(`/api/firm/${r.id}`, { method: "PATCH", body: JSON.stringify({ action: "remind" }) });
        ok += 1;
      } catch {
        /* counted below */
      }
    }
    setBusy(null);
    toast.success(`Sent ${ok} reminder${ok === 1 ? "" : "s"}${ok < targets.length ? `, ${targets.length - ok} failed` : ""}.`);
    await reload();
  };

  const toggleItem = async (startupId: string, itemKey: string, done: boolean) => {
    try {
      await api("/api/firm", { method: "POST", body: JSON.stringify({ action: "engagement", startupId, itemKey, done }) });
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    }
  };

  if (data.clients.length === 0) {
    return (
      <Card className="p-8 text-center space-y-2">
        <p className="section-title">No clients yet</p>
        <p className="text-sm text-fg-muted">Paste a list of CINs under “Add clients” to bring your whole book in at once.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, CIN or city" className="pl-9" aria-label="Search clients" />
        </div>
        <div className="sm:w-56">
          <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by lead">
            <option value="all">All clients</option>
            <option value="me">Mine</option>
            <option value="none">No lead yet</option>
            {data.staff.map((s) => (
              <option key={s.userId} value={s.userId}>
                Led by {s.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-2 z-20 tour-card rounded-2xl px-3 py-2.5 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-fg px-1">{selected.size} selected</span>
          {busy ? (
            <span className="text-sm text-fg-muted">{busy}…</span>
          ) : (
            <>
              {data.can.assign && (
                <Button size="sm" variant="secondary" onClick={() => setModal("assign")}>
                  <UserCheck className="h-4 w-4" /> Assign
                </Button>
              )}
              {data.can.request && (
                <Button size="sm" variant="secondary" onClick={() => setModal("request")}>
                  <Send className="h-4 w-4" /> Request documents
                </Button>
              )}
              {data.can.request && (
                <Button size="sm" variant="secondary" onClick={remindAll}>
                  <Bell className="h-4 w-4" /> Chase open requests
                </Button>
              )}
              {data.can.filings && (
                <Button size="sm" variant="secondary" onClick={() => setModal("filings")}>
                  <FileStack className="h-4 w-4" /> Filing packs
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </>
          )}
        </div>
      )}

      <Card className="p-0 overflow-hidden">
        <table className="stack-table w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-fg-muted border-b border-line">
              <th className="pl-4 pr-1 py-2.5 w-10 sm:w-8">
                <input
                  type="checkbox"
                  aria-label="Select all shown"
                  checked={allShown}
                  onChange={() => setSelected(allShown ? new Set() : new Set(rows.map((r) => r.id)))}
                  className="h-4 w-4 accent-[var(--brand)] cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5 font-medium">Client</th>
              <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Lead / reviewer</th>
              <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Requests</th>
              <th className="w-28 px-3 py-2.5 font-medium sm:w-auto">Onboarding</th>
              <th className="hidden pr-4 py-2.5 sm:table-cell" />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const a = assignOf.get(c.id);
              const r = reqStats.get(c.id);
              const done = doneOf.get(c.id)?.size ?? 0;
              const isOpen = open === c.id;
              return (
                <ClientRow
                  key={c.id}
                  c={c}
                  books={books.get(c.id)}
                  checked={selected.has(c.id)}
                  onCheck={() => toggle(c.id)}
                  lead={a?.leadUserId ? (nameOf.get(a.leadUserId) ?? "Former member") : null}
                  reviewer={a?.reviewerUserId ? (nameOf.get(a.reviewerUserId) ?? "Former member") : null}
                  req={r}
                  done={done}
                  open={isOpen}
                  onOpen={() => setOpen(isOpen ? null : c.id)}
                  doneKeys={doneOf.get(c.id) ?? new Set()}
                  canEdit={data.can.engagement}
                  onToggleItem={(k, v) => toggleItem(c.id, k, v)}
                />
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-6 text-sm text-fg-muted">No clients match.</p>}
      </Card>

      <AssignModal open={modal === "assign"} onClose={() => setModal(null)} data={data} ids={[...selected]} reload={reload} />
      <RequestModal open={modal === "request"} onClose={() => setModal(null)} ids={[...selected]} reload={reload} />
      <FilingsModal open={modal === "filings"} onClose={() => setModal(null)} clients={chosen} />
    </div>
  );
}

function ClientRow(props: {
  c: Client;
  /** Set when this client's books are connected and this person may open them. */
  books?: ClientBooks;
  checked: boolean;
  onCheck: () => void;
  lead: string | null;
  reviewer: string | null;
  req?: { open: number; late: number; review: number };
  done: number;
  open: boolean;
  onOpen: () => void;
  doneKeys: Set<string>;
  canEdit: boolean;
  onToggleItem: (key: string, done: boolean) => void;
}) {
  const { c, req } = props;
  const total = ENGAGEMENT_ITEMS.length;
  return (
    <>
      <tr className={`relative border-b border-line ${props.checked ? "bg-brand/[0.05]" : ""}`}>
        <td className="pl-4 pr-1 py-3 align-top max-sm:absolute max-sm:right-5">
          <input type="checkbox" aria-label={`Select ${c.name}`} checked={props.checked} onChange={props.onCheck} className="h-4 w-4 accent-[var(--brand)] cursor-pointer" />
        </td>
<td className="px-3 py-3 align-top sm:min-w-[220px] max-sm:mr-8">
          <Link href={`/startups/${c.slug}`} className="font-medium text-fg hover:underline">
            {c.name}
          </Link>
          <span className="block break-all text-xs text-fg-muted font-num">{c.cin}</span>
          <span className="mt-0.5 block text-xs text-fg-secondary sm:hidden">{props.lead ? `Lead: ${props.lead}` : "No lead"}</span>
          {props.books && (
            <button type="button" onClick={props.onOpen} aria-expanded={props.open} className="flex min-h-11 cursor-pointer items-center text-left text-[13px] font-medium text-fg underline underline-offset-4 sm:min-h-8">
              {countLine(props.books.needsYou)}
            </button>
          )}
        </td>
        <td data-label="Lead" className="px-3 py-3 align-top">
          {props.lead ? <span className="text-fg">{props.lead}</span> : <span className="text-due">No lead</span>}
          {props.reviewer && <span className="block text-xs text-fg-muted">Review: {props.reviewer}</span>}
        </td>
        <td data-label="Requests" className="px-3 py-3 align-top">
          {!req || (req.open === 0 && req.review === 0) ? (
            <span className="text-fg-faint">—</span>
          ) : (
            <span className="flex flex-wrap gap-1">
              {req.late > 0 && <span className="chip bg-late-soft text-late border-late/25">{req.late} overdue</span>}
              {req.open - req.late > 0 && <span className="chip bg-due-soft text-due border-due/25">{req.open - req.late} waiting</span>}
              {req.review > 0 && <span className="chip bg-chart-4/10 text-chart-4 border-chart-4/25">{req.review} to review</span>}
            </span>
          )}
        </td>
        <td data-label="Onboarding" className="px-3 py-3 align-top">
          <button type="button" onClick={props.onOpen} className="flex items-center gap-2 cursor-pointer text-left" aria-expanded={props.open}>
            <span className="hidden h-1.5 w-16 rounded-full bg-surface-subtle overflow-hidden sm:block">
              <span className={`block h-full rounded-full ${props.done === total ? "bg-pos" : "bg-brand"}`} style={{ width: `${(props.done / total) * 100}%` }} />
            </span>
            <span className="text-xs font-num text-fg-secondary">
              {props.done}/{total}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 text-fg-muted transition-transform ${props.open ? "rotate-180" : ""}`} />
          </button>
        </td>
        <td className="hidden pr-4 py-3 align-top text-right sm:table-cell">
          <Link href={`/startups/${c.slug}?tab=filings`} className="text-xs font-medium text-fg-secondary hover:text-fg whitespace-nowrap">
            Filings →
          </Link>
        </td>
      </tr>
      {props.open && (
        <tr className="border-b border-line bg-surface-subtle/50">
          <td colSpan={6} className="whitespace-normal px-4 py-3 sm:pl-12">
            {props.books && <ClientNeeds slug={props.books.slug} />}
            <p className="text-xs font-semibold text-fg-secondary mb-2">Onboarding checklist</p>
            <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
              {ENGAGEMENT_ITEMS.map((it) => {
                const on = props.doneKeys.has(it.key);
                return (
                  <li key={it.key}>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!props.canEdit}
                        onChange={() => props.onToggleItem(it.key, !on)}
                        className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                      />
                      <span className="min-w-0 whitespace-normal">
                        <span className={`block text-[13px] ${on ? "text-fg-muted line-through" : "text-fg"}`}>{it.label}</span>
                        <span className="block text-xs text-fg-muted">{it.hint}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-fg-muted">
              Need the letter itself? Open{" "}
              <Link href="/templates" className="underline">
                Templates
              </Link>{" "}
              and pick “Professional engagement”.
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

function AssignModal({ open, onClose, data, ids, reload }: { open: boolean; onClose: () => void; data: Overview; ids: string[]; reload: () => Promise<void> }) {
  const [lead, setLead] = useState("keep");
  const [reviewer, setReviewer] = useState("keep");
  const [saving, setSaving] = useState(false);
  const pick = (v: string) => (v === "keep" ? undefined : v === "none" ? null : v);
  const save = async () => {
    setSaving(true);
    try {
      for (let i = 0; i < ids.length; i += 100) {
        await api("/api/firm", {
          method: "POST",
          body: JSON.stringify({ action: "assign", startupIds: ids.slice(i, i + 100), leadUserId: pick(lead), reviewerUserId: pick(reviewer) }),
        });
      }
      toast.success(`Updated ${ids.length} client${ids.length === 1 ? "" : "s"}.`);
      onClose();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't assign.");
    } finally {
      setSaving(false);
    }
  };
  const options = (
    <>
      <option value="keep">Leave as is</option>
      <option value="none">Nobody</option>
      {data.staff.map((s) => (
        <option key={s.userId} value={s.userId}>
          {s.name}
        </option>
      ))}
    </>
  );
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title={`Assign ${ids.length} client${ids.length === 1 ? "" : "s"}`} description="The lead does the work; the reviewer checks it before filing.">
      <div className="space-y-4">
        <Field label="Lead">
          <Select value={lead} onChange={(e) => setLead(e.target.value)}>
            {options}
          </Select>
        </Field>
        <Field label="Reviewer">
          <Select value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
            {options}
          </Select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || (lead === "keep" && reviewer === "keep")}>
            {saving ? "Saving…" : "Assign"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function RequestModal({ open, onClose, ids, reload }: { open: boolean; onClose: () => void; ids: string[]; reload: () => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [due, setDue] = useState(() => addDays(todayIso(), 7));
  const [progress, setProgress] = useState<string | null>(null);
  const send = async () => {
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        setProgress(`Sending ${Math.min(i + CHUNK, ids.length)} of ${ids.length}`);
        await api("/api/firm", { method: "POST", body: JSON.stringify({ action: "request", startupIds: ids.slice(i, i + CHUNK), title, details, dueDate: due }) });
      }
      toast.success(`Asked ${ids.length} client${ids.length === 1 ? "" : "s"} for “${title}”. They'll get reminders until it's in.`);
      setTitle("");
      setDetails("");
      onClose();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send.");
    } finally {
      setProgress(null);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Request documents from ${ids.length} client${ids.length === 1 ? "" : "s"}`}
      description="Each client sees this on their Document requests page and is reminded before the due date, the day before, and when it's late."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {REQUEST_PRESETS.map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => {
                setTitle(p.title);
                setDetails(p.details);
              }}
              className="chip bg-surface-subtle text-fg-secondary border-line hover:text-fg cursor-pointer"
            >
              {p.title}
            </button>
          ))}
        </div>
        <Field label="What do you need?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Bank statements for April to September" maxLength={160} />
        </Field>
        <Field label="Details (optional)">
          <Textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} />
        </Field>
        <Field label="Due by">
          <Input type="date" value={due} min={todayIso()} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} disabled={Boolean(progress) || title.trim().length < 2 || !due}>
            {progress ? `${progress}…` : "Send request"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface Pack {
  key: string;
  form: string;
  title: string;
  dueDate: string | null;
  status: "to_prepare" | "prepared" | "filed";
}

/** Loads each selected client's filing packs, one client at a time, and lets the team move many at once. */
function FilingsModal({ open, onClose, clients }: { open: boolean; onClose: () => void; clients: Client[] }) {
  const [items, setItems] = useState<Array<{ client: Client; pack: Pack }> | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [srn, setSrn] = useState<Record<string, string>>({});
  const [working, setWorking] = useState<string | null>(null);

  const load = async () => {
    const out: Array<{ client: Client; pack: Pack }> = [];
    for (const [i, c] of clients.entries()) {
      setLoading(`Loading ${i + 1} of ${clients.length}`);
      try {
        const res = await api<{ packs: Pack[] }>(`/api/startups/${encodeURIComponent(c.slug)}/filings`, { method: "GET" });
        for (const p of res.packs ?? []) if (p.status !== "filed") out.push({ client: c, pack: p });
      } catch {
        /* skip clients we can't read */
      }
    }
    out.sort((a, b) => (a.pack.dueDate ?? "9999").localeCompare(b.pack.dueDate ?? "9999"));
    setItems(out);
    setLoading(null);
  };

  const k = (x: { client: Client; pack: Pack }) => `${x.client.id}|${x.pack.key}`;
  const apply = async (status: "prepared" | "filed") => {
    const targets = (items ?? []).filter((x) => pick.has(k(x)));
    if (status === "filed" && targets.some((x) => !srn[k(x)]?.trim())) return toast.error("Add the SRN for each pack you mark filed.");
    let ok = 0;
    for (const [i, x] of targets.entries()) {
      setWorking(`${i + 1} of ${targets.length}`);
      try {
        await api(`/api/startups/${encodeURIComponent(x.client.slug)}/filings`, {
          method: "PUT",
          body: JSON.stringify({ packKey: x.pack.key, form: x.pack.form, status, srn: status === "filed" ? srn[k(x)]?.trim() : null }),
        });
        ok += 1;
      } catch (e) {
        toast.error(`${x.client.name}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }
    setWorking(null);
    toast.success(`Marked ${ok} pack${ok === 1 ? "" : "s"} ${status}.`);
    setPick(new Set());
    await load();
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setItems(null);
          setPick(new Set());
          onClose();
        } else void load();
      }}
      title="Filing packs across clients"
      description="Open packs on the selected clients, soonest first. Packs are drafts for your review; file them on the MCA or FIRMS portal, then record the SRN here."
    >
      {open && items === null && !loading && (
        <Button onClick={load} variant="secondary">
          Load packs for {clients.length} client{clients.length === 1 ? "" : "s"}
        </Button>
      )}
      {loading && <p className="text-sm text-fg-muted">{loading}…</p>}
      {items && items.length === 0 && <p className="text-sm text-fg-muted">Nothing open on these clients.</p>}
      {items && items.length > 0 && (
        <div className="space-y-3">
          <ul className="divide-y divide-line border border-line rounded-xl max-h-[46vh] overflow-y-auto">
            {items.map((x) => {
              const key = k(x);
              const late = x.pack.dueDate && x.pack.dueDate < todayIso();
              return (
                <li key={key} className="p-3 flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pick.has(key)}
                    onChange={() =>
                      setPick((s) => {
                        const n = new Set(s);
                        if (n.has(key)) n.delete(key);
                        else n.add(key);
                        return n;
                      })
                    }
                    className="h-4 w-4 accent-[var(--brand)]"
                    aria-label={`Select ${x.pack.form} for ${x.client.name}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-fg">
                      {x.pack.form} · {x.client.name}
                    </span>
                    <span className={`block text-xs ${late ? "text-late" : "text-fg-muted"}`}>
                      {x.pack.dueDate ? `Due ${x.pack.dueDate}` : "No due date"} · {x.pack.status === "prepared" ? "Prepared" : "To prepare"}
                    </span>
                  </span>
                  {pick.has(key) && (
                    <Input
                      value={srn[key] ?? ""}
                      onChange={(e) => setSrn((s) => ({ ...s, [key]: e.target.value }))}
                      placeholder="SRN (to mark filed)"
                      className="w-44"
                      aria-label="SRN"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            {working && <span className="text-sm text-fg-muted self-center">Updating {working}…</span>}
            <Button variant="secondary" disabled={pick.size === 0 || Boolean(working)} onClick={() => apply("prepared")}>
              Mark prepared
            </Button>
            <Button disabled={pick.size === 0 || Boolean(working)} onClick={() => apply("filed")}>
              <CheckCircle2 className="h-4 w-4" /> Mark filed
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
