"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Globe2,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Zap,
} from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import { CompanySwitcher } from "./company-switcher";

interface DiligenceCheck {
  label: string;
  passed: boolean;
  detail: string;
}

interface ExecutionStep {
  label: string;
  detail: string;
  href?: string;
}

interface AutomationsHubProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  readinessScore: number;
  diligenceChecks: DiligenceCheck[];
}

export function AutomationsHub({
  activeCompany,
  companies,
  readinessScore,
  diligenceChecks,
}: AutomationsHubProps) {
  const router = useRouter();
  const isUs = activeCompany.jurisdiction === "US";

  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [runningId, setRunningId] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ title: string; steps: ExecutionStep[] } | null>(null);

  // New-Hire Autopilot inline inputs
  const [hireName, setHireName] = useState(isUs ? "Maya Lin" : "Kavya Subramanian");
  const [hireRole, setHireRole] = useState("Staff Software Engineer");
  const [hireComp, setHireComp] = useState(isUs ? "185000" : "2600000");
  const [hireEsops, setHireEsops] = useState(isUs ? "90000" : "25000");

  const runAutomation = async (
    workflow: "new_hire_autopilot" | "intercompany_ip_shield" | "month_end_close" | "diligence_autofix",
    title: string,
    payload?: Record<string, string>,
  ) => {
    setRunningId(workflow);
    try {
      const res = await fetch("/api/ops/automations/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflow, companyId: activeCompany.id, payload }),
      });
      const data = (await res.json()) as { steps?: ExecutionStep[]; error?: string };
      if (!res.ok || !data.steps) throw new Error(data.error || "Automation failed.");
      setLastRun({ title, steps: data.steps });
      toast.success(`${title} completed — ${data.steps.length} actions executed & logged to Audit Chain.`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not execute automation.");
    } finally {
      setRunningId(null);
    }
  };

  const handleCopilotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = copilotPrompt.trim().toLowerCase();
    if (!q) return;

    if (q.includes("close") || q.includes("payroll") || q.includes("month")) {
      await runAutomation("month_end_close", "Autonomous Month-End Close");
    } else if (q.includes("intercompany") || q.includes("transfer") || q.includes("india")) {
      await runAutomation("intercompany_ip_shield", "US ↔ India Intercompany IP Shield");
    } else if (q.includes("diligence") || q.includes("audit") || q.includes("fix") || q.includes("posh")) {
      await runAutomation("diligence_autofix", "Investor Diligence Auto-Fixer");
    } else if (q.includes("hire") || q.includes("onboard") || q.includes("offer")) {
      await runAutomation("new_hire_autopilot", "Zero-Touch New-Hire Autopilot", {
        fullName: hireName,
        designation: hireRole,
        annualComp: hireComp,
        esopOptions: hireEsops,
      });
    } else if (q.includes("nda") || q.includes("mou")) {
      const tpl = q.includes("mou") ? "legal-mou" : "legal-mutual-nda";
      router.push(`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${tpl}`);
    } else {
      toast.info("Try: 'Run month-end close', 'Run intercompany IP shield', 'Fix diligence gaps', or 'Onboard new hire'.");
    }
    setCopilotPrompt("");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Header + Natural Language Copilot Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-indigo-600 dark:text-indigo-400">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Autonomous Company OS</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-white mt-0.5">
            Autopilot Workflows &amp; Diligence Engine
          </h1>
        </div>

        <form onSubmit={handleCopilotSubmit} className="flex items-center gap-2 w-full lg:w-[460px]">
          <input
            type="text"
            value={copilotPrompt}
            onChange={(e) => setCopilotPrompt(e.target.value)}
            placeholder="Command: 'Run month-end close' or 'Fix diligence gaps'…"
            className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={runningId !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Execute</span>
          </button>
        </form>
      </div>

      {/* Live Execution Trace Banner */}
      {lastRun && (
        <section className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Executed: {lastRun.title}
            </p>
            <Link href="/audit" className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline">
              Verify in SHA-256 Audit Ledger →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {lastRun.steps.map((st, i) => (
              <div key={i} className="rounded-md bg-white dark:bg-slate-900 border border-indigo-100 dark:border-white/10 p-3 space-y-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{st.label}</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">{st.detail}</p>
                {st.href && (
                  <Link href={st.href} className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline pt-0.5">
                    <span>Open artifact</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Investor Due-Diligence Readiness Strip */}
      <section className="surface-card rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-500/30 flex flex-col items-center justify-center shrink-0">
            <span className="text-lg font-bold font-num text-indigo-700 dark:text-indigo-300">{readinessScore}%</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-950 dark:text-white">
              Series A / Investor Due-Diligence Readiness — {activeCompany.companyName}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5">
              {diligenceChecks.map((chk) => (
                <span
                  key={chk.label}
                  className={`inline-flex items-center gap-1 text-[11.5px] font-medium ${
                    chk.passed ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  <span>{chk.passed ? "✓" : "!"}</span>
                  <span>{chk.label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={runningId !== null}
          onClick={() => runAutomation("diligence_autofix", "Investor Diligence Auto-Fixer")}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{runningId === "diligence_autofix" ? "Remediating…" : "Auto-Fix Compliance Gaps"}</span>
        </button>
      </section>

      {/* 3 Core Futuristic Automation Engines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Automation 1: Zero-Touch Global New-Hire Autopilot */}
        <div className="surface-card rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 flex items-center justify-center">
                <UserPlus className="h-4 w-4" />
              </div>
              <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                {isUs ? "HR + DGCL + IRS 83(b)" : "HR + Offer + SH-6"}
              </span>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Zero-Touch New-Hire Autopilot
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Onboards employee, generates watermarked Offer Letter, drafts ESOP Board Resolution{isUs ? ", and prepares IRS §83(b) 30-day packet" : ""} in one execution.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <input
                value={hireName}
                onChange={(e) => setHireName(e.target.value)}
                placeholder="Candidate name"
                className="col-span-2 rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <input
                value={hireRole}
                onChange={(e) => setHireRole(e.target.value)}
                placeholder="Role"
                className="col-span-2 rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                value={hireComp}
                onChange={(e) => setHireComp(e.target.value)}
                placeholder={`Annual (${activeCompany.currency})`}
                className="rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-num"
              />
              <input
                type="number"
                value={hireEsops}
                onChange={(e) => setHireEsops(e.target.value)}
                placeholder="ESOP Options"
                className="rounded-md border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-num"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={runningId !== null}
            onClick={() =>
              runAutomation("new_hire_autopilot", "Zero-Touch New-Hire Autopilot", {
                fullName: hireName,
                designation: hireRole,
                annualComp: hireComp,
                esopOptions: hireEsops,
              })
            }
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-white dark:text-slate-950 disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "new_hire_autopilot" ? "Executing…" : "Run New-Hire Autopilot"}</span>
          </button>
        </div>

        {/* Automation 2: US ↔ India Intercompany Transfer Pricing & IP Shield */}
        <div className="surface-card rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-600 flex items-center justify-center">
                <Globe2 className="h-4 w-4" />
              </div>
              <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                US ↔ IN · FEMA / LUT
              </span>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Intercompany Transfer Pricing &amp; IP Shield
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Calculates arm&apos;s-length Cost-Plus 12% R&amp;D billing from live India payroll, archives the US Parent ↔ India Sub IP Assignment Deed, and issues a 0% GST LUT export invoice.
              </p>
            </div>
            <ul className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400 pt-1">
              <li>• Parent: <strong className="text-slate-900 dark:text-white">Vidyuth Labs, Inc. (US)</strong></li>
              <li>• R&amp;D Sub: <strong className="text-slate-900 dark:text-white">ML Dynamic Solutions (IN)</strong></li>
              <li>• Pricing: <strong className="text-slate-900 dark:text-white">Cost + 12% Arm&apos;s-Length Markup</strong></li>
            </ul>
          </div>

          <button
            type="button"
            disabled={runningId !== null}
            onClick={() => runAutomation("intercompany_ip_shield", "US ↔ India Intercompany IP Shield")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-white dark:text-slate-950 disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "intercompany_ip_shield" ? "Executing…" : "Run Cross-Border IP Shield"}</span>
          </button>
        </div>

        {/* Automation 3: Autonomous Month-End Close */}
        <div className="surface-card rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center">
                <TrendingUp className="h-4 w-4" />
              </div>
              <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                Payroll + Comm + CFO PDF
              </span>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Autonomous Month-End Financial Close
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Posts monthly team payroll, sweeps and settles all pending partner commissions, updates Net Profit &amp; Margin, and archives a Board CFO Close Packet on official letterhead.
              </p>
            </div>
            <ul className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-400 pt-1">
              <li>• Entity: <strong className="text-slate-900 dark:text-white">{activeCompany.domain || activeCompany.companyName}</strong></li>
              <li>• Currency: <strong className="text-slate-900 dark:text-white">{activeCompany.currency}</strong></li>
              <li>• Audit Trail: <strong className="text-slate-900 dark:text-white">SHA-256 Hash-Chained</strong></li>
            </ul>
          </div>

          <button
            type="button"
            disabled={runningId !== null}
            onClick={() => runAutomation("month_end_close", "Autonomous Month-End Financial Close")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-white dark:text-slate-950 disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "month_end_close" ? "Closing Month…" : "Run Month-End Close"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
