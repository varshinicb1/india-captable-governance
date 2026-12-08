"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Briefcase, Building2, FileClock, Users } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { buildWorkload } from "@/lib/firm/workspace";
import { toCsv } from "@/lib/firm/automations";
import { logGeneratedDocument } from "@/lib/audit/client";
import { api, Segmented, todayIso, type Overview } from "./shared";
import { ClientsPanel } from "./clients-panel";
import { RequestsPanel } from "./requests-panel";
import { UdinPanel } from "./udin-panel";
import { OnboardPanel } from "./onboard-panel";
import { BrandingPanel } from "./branding-panel";
import { DscPanel } from "./dsc-panel";
import { McaPanel } from "./mca-panel";
import { PortalsPanelLazy } from "@/components/client-portal/lazy";
import FirmHome from "@/components/cacs/firm-home";
import DraftingPanel from "@/components/cacs/drafting-panel";
import CertificatesPanel from "@/components/cacs/certificates-panel";

const panelSkeleton = () => <div className="skeleton h-72 rounded-2xl" aria-busy />;
const AutomationsPanel = dynamic(() => import("./automations-panel"), { ssr: false, loading: panelSkeleton });
const FeesPanel = dynamic(() => import("./fees-panel"), { ssr: false, loading: panelSkeleton });

type Tab = "home" | "clients" | "workload" | "requests" | "auto" | "fees" | "portals" | "mca" | "dsc" | "udin" | "onboard" | "brand" | "draft" | "certs";
const TABS: Tab[] = ["home", "clients", "workload", "requests", "auto", "fees", "portals", "mca", "dsc", "udin", "onboard", "brand", "draft", "certs"];

export default function PracticeWorkspace() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "home";
    const t = new URLSearchParams(window.location.search).get("tab");
    return (TABS.includes(t as Tab) ? t : "home") as Tab;
  });

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>("/api/firm"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your practice.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const changeTab = (t: Tab) => {
    setTab(t);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("tab", t);
      if (t !== "home") {
        u.searchParams.delete("view");
        u.searchParams.delete("company");
      }
      window.history.replaceState(null, "", u);
    } catch {
      /* ignore */
    }
  };

  const today = todayIso();
  const stats = useMemo(() => {
    if (!data) return null;
    const open = data.requests.filter((r) => r.status === "open");
    return {
      clients: data.clients.length,
      unassigned: data.clients.filter((c) => !data.assignments.find((a) => a.startupId === c.id)?.leadUserId).length,
      overdue: open.filter((r) => r.dueDate < today).length,
      toReview: data.requests.filter((r) => r.status === "submitted").length,
    };
  }, [data, today]);

  if (error) {
    return (
      <div className="page">
        <Card className="p-6 text-sm text-fg-secondary">{error}</Card>
      </div>
    );
  }
  if (!data || !stats) {
    return (
      <div className="page space-y-4" aria-busy>
        <div className="skeleton h-9 w-64 rounded-xl" />
        <div className="skeleton h-24 rounded-2xl" />
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    );
  }

  const firmLabel = data.branding.displayName || data.firm.name;

  return (
    <div className="page space-y-6" data-tour="practice">
      <header className="flex flex-col gap-1">
        <h1 className="page-title text-fg">{firmLabel}</h1>
        <p className="text-sm text-fg-muted">Every client in one place: what’s due, what they’ve asked for, and who’s on it.</p>
      </header>

      {tab !== "home" && tab !== "draft" && tab !== "certs" && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={Building2} label="Clients" value={stats.clients} />
        <Stat icon={Users} label="Without a lead" value={stats.unassigned} warn={stats.unassigned > 0} />
        <Stat icon={FileClock} label="Requests overdue" value={stats.overdue} late={stats.overdue > 0} />
        <Stat icon={Briefcase} label="Answers to review" value={stats.toReview} />
      </div>
      )}

      <Segmented<Tab>
        value={tab}
        onChange={changeTab}
        options={[
          { id: "home", label: "Dashboard" },
          { id: "clients", label: "Clients" },
          { id: "workload", label: "Team workload" },
          { id: "requests", label: `Document requests${stats.toReview ? ` · ${stats.toReview}` : ""}` },
          { id: "auto", label: "Automations" },
          { id: "fees", label: "Fees" },
          { id: "portals", label: "Client portals" },
          ...(data.can.udinRead ? [{ id: "mca" as const, label: "MCA data" }] : []),
          ...(data.can.udinRead ? [{ id: "dsc" as const, label: "DSC & KYC" }] : []),
          ...(data.can.udinRead ? [{ id: "udin" as const, label: "UDIN log" }] : []),
          ...(data.can.onboard ? [{ id: "onboard" as const, label: "Add clients" }] : []),
          { id: "draft", label: "Drafting" },
          { id: "certs", label: "Certificates" },
          { id: "brand", label: "Branding & referrals" },
        ]}
      />

      {tab === "home" && <FirmHome onOpenTab={(t) => changeTab(TABS.includes(t as Tab) ? (t as Tab) : "home")} />}
      {tab === "draft" && <DraftingPanel clients={data.clients.map((c) => ({ id: c.id, name: c.name, cin: c.cin }))} />}
      {tab === "certs" && <CertificatesPanel clients={data.clients.map((c) => ({ id: c.id, name: c.name }))} />}

      {tab === "clients" && <ClientsPanel data={data} reload={load} />}
      {tab === "workload" && <Workload data={data} reload={load} />}
      {tab === "auto" && <AutomationsPanel data={data} />}
      {tab === "fees" && <FeesPanel data={data} />}
      {tab === "requests" && <RequestsPanel data={data} reload={load} />}
      {tab === "portals" && <PortalsPanelLazy />}
      {tab === "mca" && <McaPanel data={data} />}
      {tab === "dsc" && <DscPanel data={data} />}
      {tab === "udin" && <UdinPanel data={data} reload={load} />}
      {tab === "onboard" && <OnboardPanel data={data} reload={load} />}
      {tab === "brand" && <BrandingPanel data={data} reload={load} />}
    </div>
  );
}

function Stat({ icon: Icon, label, value, warn, late }: { icon: typeof Users; label: string; value: number; warn?: boolean; late?: boolean }) {
  return (
    <Card className="p-4 flex items-center gap-3">
      <span className={`h-10 w-10 shrink-0 rounded-full grid place-items-center ${late ? "bg-late-soft text-late" : warn ? "bg-due-soft text-due" : "bg-surface-subtle text-fg-secondary"}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className={`block font-num text-2xl font-semibold leading-none ${late ? "text-late" : "text-fg"}`}>{value}</span>
        <span className="block text-xs text-fg-muted mt-1">{label}</span>
      </span>
    </Card>
  );
}

/** One row per client: who owns it, open and overdue requests, review queue, DSC expiries. Logged before it is saved. */
async function downloadStatusReport(data: Overview) {
  const today = todayIso();
  const month = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  const staff = new Map(data.staff.map((s) => [s.userId, s.name]));
  const rows: Array<Array<string | number>> = [
    ["Client", "CIN", "Lead", "Reviewer", "Open requests", "Overdue requests", "Answers to review", "Oldest overdue due date", "DSCs expiring in 30 days", "Onboarding checklist done"],
  ];
  for (const c of data.clients) {
    const a = data.assignments.find((x) => x.startupId === c.id);
    const reqs = data.requests.filter((r) => r.startupId === c.id);
    const late = reqs.filter((r) => r.status === "open" && r.dueDate < today).sort((x, y) => x.dueDate.localeCompare(y.dueDate));
    rows.push([
      c.name,
      c.cin,
      (a?.leadUserId && staff.get(a.leadUserId)) || "",
      (a?.reviewerUserId && staff.get(a.reviewerUserId)) || "",
      reqs.filter((r) => r.status === "open").length,
      late.length,
      reqs.filter((r) => r.status === "submitted").length,
      late[0]?.dueDate ?? "",
      data.directors.filter((d) => d.startupId === c.id && d.dscExpiry && d.dscExpiry <= month).length,
      `${data.engagement.filter((e) => e.startupId === c.id && e.done).length}/10`,
    ]);
  }
  const csv = toCsv(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  await logGeneratedDocument({ kind: "practice_status", title: `Practice status ${today}`, format: "csv", content: blob });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `practice-status-${today}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Workload({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const unassigned = data.clients.filter((c) => !data.assignments.find((a) => a.startupId === c.id)?.leadUserId).length;
  const balance = async () => {
    setBusy(true);
    try {
      const r = await api<{ assigned: number }>("/api/firm/automations", { method: "POST", body: JSON.stringify({ action: "balance" }) });
      toast.success(r.assigned ? `Gave ${r.assigned} client${r.assigned === 1 ? "" : "s"} a lead, evening out the team.` : "Every client already has a lead.");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't balance.");
    } finally {
      setBusy(false);
    }
  };
  const report = async () => {
    try {
      await downloadStatusReport(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't build the report.");
    }
  };
  const rows = buildWorkload({
    staff: data.staff,
    assignments: data.assignments,
    requests: data.requests,
    clientIds: data.clients.map((c) => c.id),
    today: todayIso(),
  });
  const max = Math.max(1, ...rows.map((r) => r.leadClients));
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-5 pt-5 pb-3 flex flex-col sm:flex-row sm:items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="section-title">Who is carrying what</h2>
          <p className="text-xs text-fg-muted">Clients each person leads, plus document requests still open on those clients.</p>
          <button type="button" className="mt-1 text-xs underline text-fg-secondary cursor-pointer" onClick={() => void report()}>
            Download status report (CSV)
          </button>
        </div>
        {data.can.assign && unassigned > 0 && (
          <Button onClick={() => void balance()} disabled={busy}>
            Give {unassigned} client{unassigned === 1 ? "" : "s"} a lead
          </Button>
        )}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-fg-muted border-y border-line">
            <th className="px-5 py-2 font-medium">Person</th>
            <th className="px-3 py-2 font-medium">Leads</th>
            <th className="px-3 py-2 font-medium">Reviews</th>
            <th className="px-3 py-2 font-medium">Waiting on client</th>
            <th className="px-3 py-2 font-medium">Overdue</th>
            <th className="px-5 py-2 font-medium">To review</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId ?? "none"} className="border-b border-line last:border-0">
              <td className="px-5 py-3">
                <span className={`font-medium ${r.userId ? "text-fg" : "text-due"}`}>{r.name}</span>
                {r.role && <span className="ml-2 text-xs text-fg-muted">{r.role.replace(/_/g, " ")}</span>}
              </td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className="font-num w-6">{r.leadClients}</span>
                  <span className="hidden sm:block h-1.5 w-24 rounded-full bg-surface-subtle overflow-hidden">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${(r.leadClients / max) * 100}%` }} />
                  </span>
                </div>
              </td>
              <td className="px-3 py-3 font-num">{r.reviewClients}</td>
              <td className="px-3 py-3 font-num">{r.openRequests}</td>
              <td className={`px-3 py-3 font-num ${r.overdueRequests ? "text-late font-semibold" : ""}`}>{r.overdueRequests}</td>
              <td className="px-5 py-3 font-num">{r.awaitingReview}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
