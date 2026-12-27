"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Building2, ChevronRight, Lock } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/primitives";
import { plainTitle } from "@/lib/books/returns";
import { api, fmtDate } from "@/components/firm/shared";

type Urgency = "overdue" | "urgent" | "pending";

interface FirmTask {
  id: string;
  opsCompanyId: string;
  companyName: string;
  deadlineId: string | null;
  source: "calendar" | "request";
  title: string;
  authority: string;
  dueDate: string | null;
  status: string;
  note: string;
  firmNote: string;
  createdBy: string;
  createdAt: string;
}
interface PendingRow {
  key: string;
  companyKey: string;
  companyName: string;
  title: string;
  authority: string;
  dueDate: string | null;
  urgency: Urgency;
  access: "client" | "assigned";
  taskId: string | null;
  status: string;
}
interface Company {
  key: string;
  name: string;
  cin: string;
  startupId: string | null;
  slug: string | null;
  access: "client" | "assigned";
}
export interface FirmHomeData {
  firm: { id: string; name: string; kind: string };
  premium: boolean;
  plan: string;
  today: string;
  companies: Company[];
  pending: PendingRow[];
  tasks: FirmTask[];
  hireRequests: FirmTask[] | null;
  can: { work: boolean };
}
interface Position {
  access: "client" | "assigned";
  name: string;
  cin: string;
  deadlines: Array<{ id: string; title: string; authority: string; dueDate: string; status: string }>;
  tasks: FirmTask[];
}

const OPEN = new Set(["assigned", "in_progress"]);
const urgencyOf = (due: string | null, today: string): Urgency => {
  if (!due) return "pending";
  const d = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return d < 0 ? "overdue" : d <= 7 ? "urgent" : "pending";
};

export function UrgencyChip({ u }: { u: Urgency }) {
  const [label, cls] =
    u === "overdue" ? ["Overdue", "bg-late-soft text-late border-late/25"] : u === "urgent" ? ["Urgent", "bg-due-soft text-due border-due/25"] : ["Pending", "bg-surface-subtle text-fg-secondary border-line"];
  return <span className={`chip ${cls}`}>{label}</span>;
}

const STATUS_LABEL: Record<string, string> = { assigned: "New", in_progress: "In progress", done: "Done", declined: "Declined", cancelled: "Withdrawn", open: "" };

/**
 * The CA/CS firm's home: how many companies it looks after (opens the list, then one company's position),
 * pending compliance across all of them, and requests from client companies. Built for firms, not a copy of
 * the company dashboard.
 */
export default function FirmHome({ onOpenTab }: { onOpenTab: (tab: string) => void }) {
  const [data, setData] = useState<FirmHomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"home" | "companies" | "company">(() => {
    if (typeof window === "undefined") return "home";
    const p = new URLSearchParams(window.location.search);
    return p.get("company") ? "company" : p.get("view") === "companies" ? "companies" : "home";
  });
  const [companyKey, setCompanyKey] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("company")));
  const [invite, setInvite] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("invite")));

  const load = useCallback(async () => {
    try {
      setData(await api<FirmHomeData>("/api/cacs?view=firm"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your dashboard.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const go = (v: "home" | "companies" | "company", key: string | null = null) => {
    setView(v);
    setCompanyKey(key);
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("view");
      u.searchParams.delete("company");
      if (v === "companies") u.searchParams.set("view", "companies");
      if (v === "company" && key) u.searchParams.set("company", key);
      window.history.replaceState(null, "", u);
    } catch {
      /* ignore */
    }
  };

  const move = async (taskId: string, to: "in_progress" | "done" | "declined" | "assigned", note?: string) => {
    try {
      await api("/api/cacs", { method: "POST", body: JSON.stringify({ action: "task_status", taskId, to, note }) });
      toast.success(to === "done" ? "Marked done. The company sees it on their calendar." : to === "declined" ? "Sent back to the company." : "Updated.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  };

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!data) return <div className="skeleton h-72 rounded-2xl" aria-busy />;

  const requests = data.tasks.filter((t) => t.source === "request" && OPEN.has(t.status));
  const clientCount = data.companies.filter((c) => c.access === "client").length;

  return (
    <div className="space-y-6">
      {invite && <InviteBanner token={invite} onDone={() => { setInvite(null); void load(); }} />}
      {!data.premium && (
        <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <p className="text-sm text-fg-secondary">
            You&apos;re on the free CA/CS tier: tasks your clients assign to you stay free. Managing clients, drafting, e-signing and certificates need a firm plan.
          </p>
          <Link href="/billing" className="text-sm font-medium text-fg underline underline-offset-4 shrink-0">
            See firm plans
          </Link>
        </Card>
      )}

      {view === "company" && companyKey ? (
        <CompanyPosition
          id={companyKey}
          today={data.today}
          company={data.companies.find((c) => c.key === companyKey) ?? null}
          canWork={data.can.work}
          onBack={() => go("companies")}
          onMove={move}
          onOpenTab={onOpenTab}
        />
      ) : view === "companies" ? (
        <CompanyList companies={data.companies} pending={data.pending} onBack={() => go("home")} onOpen={(k) => go("company", k)} />
      ) : (
        <>
          {data.companies.length === 0 && (
            <div className="surface-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="section-title text-fg">Add your first clients</h2>
                <p className="text-sm text-fg-muted mt-1">
                  Paste their CINs or upload a CSV. Each client gets its registers, deadlines and filing packs straight away.
                </p>
              </div>
              <button type="button" onClick={() => onOpenTab("onboard")} className="btn btn-primary shrink-0 self-start sm:self-auto">
                Add clients
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => go("companies")}
            className="surface-card rounded-2xl p-5 sm:p-6 w-full text-left flex items-center gap-4 cursor-pointer hover:bg-surface-subtle transition-colors"
          >
            <span className="h-12 w-12 shrink-0 rounded-full grid place-items-center bg-surface-subtle text-fg-secondary">
              <Building2 className="h-6 w-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-num text-4xl font-semibold leading-none text-fg">{data.companies.length}</span>
              <span className="block text-sm text-fg-muted mt-1.5">
                {data.companies.length === 1 ? "company" : "companies"} you manage
                {data.companies.length !== clientCount ? ` · ${clientCount} full clients, ${data.companies.length - clientCount} sending you tasks` : ""}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 text-fg-muted" aria-hidden />
          </button>

          <PendingTable rows={data.pending} today={data.today} canWork={data.can.work} onMove={move} onOpen={(k) => go("company", k)} />

          <Card className="p-0 overflow-hidden">
            <div className="px-5 pt-5 pb-3">
              <h2 className="section-title">Client requests</h2>
              <p className="text-xs text-fg-muted">Compliances your client companies asked you for from their side.</p>
            </div>
            {requests.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-fg-muted">No open requests from clients.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="stack-table w-full text-sm min-w-[560px]">
                  <thead>
                    <tr className="text-left text-xs text-fg-muted border-y border-line">
                      <th className="px-5 py-2 font-medium">Company</th>
                      <th className="px-3 py-2 font-medium">Request</th>
                      <th className="px-3 py-2 font-medium">Needed by</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-5 py-2 font-medium text-right">Next</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((t) => (
                      <tr key={t.id} className="border-b border-line last:border-0 align-top">
                        <td className="px-5 py-3 font-medium text-fg">{t.companyName}</td>
                        <td className="px-3 py-3">
                          <span className="block text-fg">{t.title}</span>
                          {t.note && <span className="block text-xs text-fg-muted">{t.note}</span>}
                          <span className="block text-xs text-fg-faint">From {t.createdBy}</span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {t.dueDate ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="font-num">{fmtDate(t.dueDate)}</span>
                              <UrgencyChip u={urgencyOf(t.dueDate, data.today)} />
                            </span>
                          ) : (
                            <span className="text-fg-muted">Not given</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-fg-secondary">{STATUS_LABEL[t.status] ?? t.status}</td>
                        <td className="px-5 py-3 text-right">{data.can.work && <TaskActions status={t.status} onMove={(to) => void move(t.id, to)} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {data.hireRequests && <HireRequests rows={data.hireRequests} reload={load} />}
        </>
      )}
    </div>
  );
}

function TaskActions({ status, onMove }: { status: string; onMove: (to: "in_progress" | "done" | "declined") => void }) {
  return (
    <span className="inline-flex items-center gap-3 whitespace-nowrap">
      {status === "assigned" ? (
        <Button size="sm" variant="secondary" onClick={() => onMove("in_progress")}>
          Start
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => onMove("done")}>
          Mark done
        </Button>
      )}
      <button type="button" className="text-xs text-fg-muted underline underline-offset-4 cursor-pointer" onClick={() => onMove("declined")}>
        Decline
      </button>
    </span>
  );
}

function PendingTable({
  rows,
  today,
  canWork,
  onMove,
  onOpen,
}: {
  rows: PendingRow[];
  today: string;
  canWork: boolean;
  onMove: (taskId: string, to: "in_progress" | "done" | "declined") => Promise<void>;
  onOpen: (key: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | Urgency>("all");
  const counts = useMemo(() => ({ overdue: rows.filter((r) => r.urgency === "overdue").length, urgent: rows.filter((r) => r.urgency === "urgent").length }), [rows]);
  const shown = rows.filter((r) => filter === "all" || r.urgency === filter).slice(0, 200);
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-5 pt-5 pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="section-title">Pending compliance</h2>
          <p className="text-xs text-fg-muted">
            Across every client, due in the next 60 days or already late.{" "}
            {counts.overdue > 0 && <span className="text-late font-medium">{counts.overdue} overdue.</span>}
          </p>
        </div>
        <div className="inline-flex rounded-full p-0.5 bg-surface-subtle border border-line text-xs" role="tablist">
          {(
            [
              ["all", `All ${rows.length}`],
              ["overdue", `Overdue ${counts.overdue}`],
              ["urgent", `Urgent ${counts.urgent}`],
              ["pending", "Pending"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
              className={`shrink-0 rounded-full px-3 py-1.5 font-semibold cursor-pointer ${filter === id ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-fg-muted">Nothing pending here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="stack-table w-full text-sm min-w-[620px]">
            <thead>
              <tr className="text-left text-xs text-fg-muted border-y border-line">
                <th className="px-5 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Compliance</th>
                <th className="px-3 py-2 font-medium">Due</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-5 py-2 font-medium text-right">Next</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} className="border-b border-line last:border-0 align-top">
                  <td className="px-5 py-3">
                    <button type="button" onClick={() => onOpen(r.companyKey)} className="font-medium text-fg text-left hover:underline underline-offset-4 cursor-pointer">
                      {r.companyName}
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <span className="block text-fg">{plainTitle(r.title)}</span>
                    {r.authority && <span className="block text-xs text-fg-muted">{r.authority}</span>}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <span className="font-num">{r.dueDate ? fmtDate(r.dueDate) : ""}</span>
                      <UrgencyChip u={r.urgency ?? urgencyOf(r.dueDate, today)} />
                    </span>
                  </td>
                  <td className="px-3 py-3 text-fg-secondary text-xs whitespace-nowrap">{r.taskId ? STATUS_LABEL[r.status] ?? r.status : "On calendar"}</td>
                  <td className="px-5 py-3 text-right">{canWork && r.taskId && OPEN.has(r.status) && <TaskActions status={r.status} onMove={(to) => void onMove(r.taskId!, to)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function CompanyList({ companies, pending, onBack, onOpen }: { companies: Company[]; pending: PendingRow[]; onBack: () => void; onOpen: (key: string) => void }) {
  const [q, setQ] = useState("");
  const stats = useMemo(() => {
    const m = new Map<string, { overdue: number; open: number }>();
    for (const p of pending) {
      const s = m.get(p.companyKey) ?? { overdue: 0, open: 0 };
      s.open += 1;
      if (p.urgency === "overdue") s.overdue += 1;
      m.set(p.companyKey, s);
    }
    return m;
  }, [pending]);
  const list = companies.filter((c) => !q.trim() || `${c.name} ${c.cin}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-5 pt-5 pb-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Back to dashboard" className="btn btn-ghost btn-icon btn-sm">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="section-title">Companies you manage</h2>
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or CIN" className="sm:w-64" aria-label="Search companies" />
      </div>
      {list.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-fg-muted">{companies.length ? "No company matches." : "No companies yet. Add clients, or ask your clients to assign you a compliance."}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((c) => {
            const s = stats.get(c.key);
            return (
              <li key={c.key}>
                <button type="button" onClick={() => onOpen(c.key)} className="w-full text-left px-5 py-3.5 flex items-center gap-3 hover:bg-surface-subtle cursor-pointer">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-fg truncate">{c.name}</span>
                    <span className="block text-xs text-fg-muted">
                      {c.access === "assigned" ? "Sends you tasks" : c.cin ? <span className="font-mono">{c.cin}</span> : "Client"}
                    </span>
                  </span>
                  {s && (
                    <span className="text-xs text-fg-muted whitespace-nowrap">
                      {s.overdue > 0 && <span className="text-late font-medium">{s.overdue} overdue · </span>}
                      {s.open} pending
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-fg-muted shrink-0" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function CompanyPosition({
  id,
  today,
  company,
  canWork,
  onBack,
  onMove,
  onOpenTab,
}: {
  id: string;
  today: string;
  company: Company | null;
  canWork: boolean;
  onBack: () => void;
  onMove: (taskId: string, to: "in_progress" | "done" | "declined") => Promise<void>;
  onOpenTab: (tab: string) => void;
}) {
  const [pos, setPos] = useState<Position | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setPos(await api<Position>(`/api/cacs?view=position&id=${encodeURIComponent(id)}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this company.");
    }
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!pos) return <div className="skeleton h-72 rounded-2xl" aria-busy />;

  const open = pos.deadlines.filter((d) => d.status !== "filed");
  const overdue = open.filter((d) => d.dueDate < today).length;
  const filed = pos.deadlines.length - open.length;
  const taskByDeadline = new Map(pos.tasks.filter((t) => t.deadlineId).map((t) => [t.deadlineId!, t]));

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onBack} aria-label="Back to companies" className="btn btn-ghost btn-icon btn-sm mt-0.5">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-fg">{pos.name || company?.name}</h2>
          <p className="text-xs text-fg-muted">
            {pos.access === "client" ? (pos.cin ? <span className="font-mono">{pos.cin}</span> : "Client") : "Sends you tasks. You see only what they assign to you."}
          </p>
        </div>
      </div>

      {pos.access === "client" ? (
        <>
          <div className="kpi-strip grid-cols-3 divide-x divide-line">
            <div className="p-4">
              <p className="text-xs font-medium text-fg-muted">Overdue</p>
              <p className={`text-2xl font-semibold font-num mt-1.5 ${overdue ? "text-late" : "text-fg"}`}>{overdue}</p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-fg-muted">Still to file</p>
              <p className="text-2xl font-semibold font-num mt-1.5 text-fg">{open.length}</p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-fg-muted">Filed</p>
              <p className="text-2xl font-semibold font-num mt-1.5 text-fg">{filed}</p>
            </div>
          </div>
          <Card className="p-0 overflow-hidden">
            <div className="px-5 pt-5 pb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="section-title">Compliance position</h3>
              <span className="flex flex-wrap gap-4 text-sm">
                <Link href={`/calendar?company=${encodeURIComponent(id)}`} className="underline underline-offset-4 text-fg">
                  Open calendar
                </Link>
                {company?.slug && (
                  <Link href={`/filings/${company.slug}`} className="underline underline-offset-4 text-fg">
                    Secretarial desk
                  </Link>
                )}
                <button type="button" onClick={() => onOpenTab("draft")} className="underline underline-offset-4 text-fg cursor-pointer">
                  Draft a resolution
                </button>
              </span>
            </div>
            <ul className="divide-y divide-line border-t border-line text-sm">
              {pos.deadlines.length === 0 && <li className="px-5 py-4 text-fg-muted">No calendar items yet.</li>}
              {pos.deadlines.map((d) => {
                const t = taskByDeadline.get(d.id);
                return (
                  <li key={d.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="min-w-0 flex-1">
                      <span className="block text-fg">{d.title}</span>
                      <span className="block text-xs text-fg-muted">{d.authority}</span>
                    </span>
                    <span className="font-num text-fg-secondary whitespace-nowrap">{fmtDate(d.dueDate)}</span>
                    {d.status === "filed" ? <span className="chip bg-pos-soft text-pos border-pos/25">Filed</span> : <UrgencyChip u={urgencyOf(d.dueDate, today)} />}
                    {t && OPEN.has(t.status) && canWork && <TaskActions status={t.status} onMove={(to) => void onMove(t.id, to).then(load)} />}
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      ) : (
        <>
          <Card className="p-0 overflow-hidden">
            <div className="px-5 pt-5 pb-3">
              <h3 className="section-title">Tasks from this company</h3>
            </div>
            <ul className="divide-y divide-line border-t border-line text-sm">
              {pos.tasks.map((t) => (
                <li key={t.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="min-w-0 flex-1">
                    <span className="block text-fg">{t.title}</span>
                    {t.note && <span className="block text-xs text-fg-muted">{t.note}</span>}
                  </span>
                  {t.dueDate && <span className="font-num text-fg-secondary whitespace-nowrap">{fmtDate(t.dueDate)}</span>}
                  <span className="text-xs text-fg-muted">{STATUS_LABEL[t.status] ?? t.status}</span>
                  {OPEN.has(t.status) && canWork && <TaskActions status={t.status} onMove={(to) => void onMove(t.id, to).then(load)} />}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-5 flex items-start gap-3">
            <Lock className="h-5 w-5 text-fg-muted shrink-0 mt-0.5" aria-hidden />
            <p className="text-sm text-fg-secondary">
              Their full calendar, registers, drafting and certificates open when the company adds you as their CA/CS firm on a firm plan.{" "}
              <Link href="/billing" className="underline underline-offset-4 text-fg">
                See firm plans
              </Link>
            </p>
          </Card>
        </>
      )}
    </div>
  );
}

function HireRequests({ rows, reload }: { rows: FirmTask[]; reload: () => Promise<void> }) {
  const [emails, setEmails] = useState<Record<string, string>>({});
  const assign = async (id: string) => {
    try {
      const r = await api<{ firm: string }>("/api/cacs", { method: "POST", body: JSON.stringify({ action: "hire_assign", taskId: id, email: emails[id] ?? "" }) });
      toast.success(`Assigned to ${r.firm}.`);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't assign.");
    }
  };
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-5 pt-5 pb-3">
        <h2 className="section-title">Hire requests</h2>
        <p className="text-xs text-fg-muted">Companies with no CA/CS. Only the Stakethread team sees this. Agree the fee with the company before assigning.</p>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-fg-muted">No one waiting.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line text-sm">
          {rows.map((t) => (
            <li key={t.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-fg">{t.companyName}</span>
                <span className="block text-xs text-fg-muted">
                  {t.title}
                  {t.dueDate ? ` · due ${fmtDate(t.dueDate)}` : ""} · asked by {t.createdBy}
                </span>
              </span>
              <Input
                type="email"
                placeholder="CA/CS firm owner's email"
                value={emails[t.id] ?? ""}
                onChange={(e) => setEmails((m) => ({ ...m, [t.id]: e.target.value }))}
                className="sm:w-60"
                aria-label={`CA/CS for ${t.companyName}`}
              />
              <Button size="sm" variant="secondary" onClick={() => void assign(t.id)} disabled={!emails[t.id]}>
                Assign
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function InviteBanner({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<{ invite: { companyName: string; title: string; dueDate: string | null; from: string }; activeOrg: { name: string; kind: string } | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<NonNullable<typeof info>>(`/api/cacs?view=invite&token=${encodeURIComponent(token)}`)
      .then(setInfo)
      .catch((e) => setError(e instanceof Error ? e.message : "This invitation can't be opened."));
  }, [token]);
  const clear = () => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("invite");
      window.history.replaceState(null, "", u);
    } catch {
      /* ignore */
    }
  };
  const accept = async () => {
    setBusy(true);
    try {
      const r = await api<{ switched: boolean }>("/api/cacs", { method: "POST", body: JSON.stringify({ action: "accept_invite", token }) });
      clear();
      toast.success("Accepted. The task is in your list.");
      // A new workspace was made and is now active: reload so the nav and data follow it.
      if (r.switched) window.location.reload();
      else onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't accept.");
    } finally {
      setBusy(false);
    }
  };
  if (error) return <Card className="p-4 text-sm text-fg-secondary">{error}</Card>;
  if (!info) return null;
  const asPractice = info.activeOrg?.kind === "practice";
  return (
    <Card className="p-5 space-y-3 border-accent">
      <p className="text-sm text-fg">
        <span className="font-semibold">{info.invite.from}</span> at <span className="font-semibold">{info.invite.companyName}</span> asked you to handle{" "}
        <span className="font-semibold">{info.invite.title}</span>
        {info.invite.dueDate ? `, due ${fmtDate(info.invite.dueDate)}` : ""}.
      </p>
      <p className="text-xs text-fg-muted">
        {asPractice
          ? `It goes into ${info.activeOrg!.name}'s task list. Working on client tasks is free.`
          : "We'll set up a free CA/CS workspace for you. Working on client tasks is free."}
      </p>
      <Button onClick={() => void accept()} disabled={busy}>
        {busy ? "Accepting…" : "Accept task"}
      </Button>
    </Card>
  );
}
