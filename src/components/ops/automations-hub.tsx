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
  // The cross-border workflow only makes sense when this user can open both the US parent and the India sub.
  const companyIds = new Set(companies.map((c) => c.id));
  const hasIntercompanyPair = companyIds.has("mldynamic") && companyIds.has("vidyuthlabs");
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
    <div className="page space-y-10">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Header + Natural Language Copilot Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Runs the busywork for you</span>
          </div>
          <h1 className="page-title text-fg mt-0.5">
            Autopilot
          </h1>
        </div>

        <form onSubmit={handleCopilotSubmit} className="flex items-center gap-2 w-full lg:w-[460px]">
          <input
            type="text"
            value={copilotPrompt}
            onChange={(e) => setCopilotPrompt(e.target.value)}
            placeholder="Try “close the month” or “fix diligence gaps”"
            className="flex-1 h-9 rounded-lg border border-line bg-surface px-3 text-[13px] text-fg placeholder:text-fg-faint hover:border-line-strong focus:border-fg/40 focus:ring-3 focus:ring-fg/[0.07] focus:outline-none focus-visible:outline-none transition-[border-color,box-shadow]"
          />
          <button
            type="submit"
            disabled={runningId !== null}
            className="btn btn-primary shrink-0"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Execute</span>
          </button>
        </form>
      </div>

      {/* Live Execution Trace Banner */}
      {lastRun && (
        <section className="rounded-xl border border-accent/25 bg-accent-soft p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-pos" />
              Executed: {lastRun.title}
            </p>
            <Link href="/audit" className="text-xs font-semibold text-accent hover:underline">
              Verify in SHA-256 Audit Ledger →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {lastRun.steps.map((st, i) => (
              <div key={i} className="rounded-lg bg-surface border border-line p-3 space-y-1">
                <p className="text-xs font-semibold text-fg">{st.label}</p>
                <p className="text-xs text-fg-secondary">{st.detail}</p>
                {st.href && (
                  <Link href={st.href} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline pt-0.5">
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
      <section className="surface-card rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-xl bg-surface-subtle border border-line flex flex-col items-center justify-center shrink-0">
            <span className="text-lg font-semibold font-num text-fg">{readinessScore}%</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-fg">
              Series A / Investor Due-Diligence Readiness — {activeCompany.companyName}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5">
              {diligenceChecks.map((chk) => (
                <span
                  key={chk.label}
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    chk.passed ? "text-pos dark:text-pos" : "text-due dark:text-due"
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
          className="btn btn-primary shrink-0"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{runningId === "diligence_autofix" ? "Remediating…" : "Auto-Fix Compliance Gaps"}</span>
        </button>
      </section>

      {/* 3 Core Futuristic Automation Engines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Automation 1: Zero-Touch Global New-Hire Autopilot */}
        <div className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-surface-subtle border border-line text-fg-secondary flex items-center justify-center">
                <UserPlus className="h-4 w-4" />
              </div>
              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-fg-muted">
                {isUs ? "HR + DGCL + IRS 83(b)" : "HR + Offer + SH-6"}
              </span>
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-fg">
                Zero-Touch New-Hire Autopilot
              </h2>
              <p className="text-xs text-fg-secondary mt-1">
                Onboards employee, generates watermarked Offer Letter, drafts ESOP Board Resolution{isUs ? ", and prepares IRS §83(b) 30-day packet" : ""} in one execution.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <input
                value={hireName}
                onChange={(e) => setHireName(e.target.value)}
                placeholder="Candidate name"
                className="col-span-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
              />
              <input
                value={hireRole}
                onChange={(e) => setHireRole(e.target.value)}
                placeholder="Role"
                className="col-span-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                value={hireComp}
                onChange={(e) => setHireComp(e.target.value)}
                placeholder={`Annual (${activeCompany.currency})`}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-num"
              />
              <input
                type="number"
                value={hireEsops}
                onChange={(e) => setHireEsops(e.target.value)}
                placeholder="ESOP Options"
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-num"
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
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover dark:bg-accent dark:text-canvas disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "new_hire_autopilot" ? "Executing…" : "Run New-Hire Autopilot"}</span>
          </button>
        </div>

        {/* Automation 2: US ↔ India Intercompany Transfer Pricing & IP Shield */}
        {hasIntercompanyPair && (
        <div className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-surface-subtle border border-line text-fg-secondary flex items-center justify-center">
                <Globe2 className="h-4 w-4" />
              </div>
              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-fg-muted">
                US ↔ IN · FEMA / LUT
              </span>
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-fg">
                Intercompany Transfer Pricing &amp; IP Shield
              </h2>
              <p className="text-xs text-fg-secondary mt-1">
                Calculates arm&apos;s-length Cost-Plus 12% R&amp;D billing from live India payroll, archives the US Parent ↔ India Sub IP Assignment Deed, and issues a 0% GST LUT export invoice.
              </p>
            </div>
            <ul className="space-y-1.5 text-xs text-fg-secondary pt-1">
              <li>• Parent: <strong className="text-fg">Vidyuth Labs, Inc. (US)</strong></li>
              <li>• R&amp;D Sub: <strong className="text-fg">ML Dynamic Solutions (IN)</strong></li>
              <li>• Pricing: <strong className="text-fg">Cost + 12% Arm&apos;s-Length Markup</strong></li>
            </ul>
          </div>

          <button
            type="button"
            disabled={runningId !== null}
            onClick={() => runAutomation("intercompany_ip_shield", "US ↔ India Intercompany IP Shield")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover dark:bg-accent dark:text-canvas disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "intercompany_ip_shield" ? "Executing…" : "Run Cross-Border IP Shield"}</span>
          </button>
        </div>
        )}

        {/* Automation 3: Autonomous Month-End Close */}
        <div className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-surface-subtle border border-line text-fg-secondary flex items-center justify-center">
                <TrendingUp className="h-4 w-4" />
              </div>
              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-fg-muted">
                Payroll + Comm + CFO PDF
              </span>
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-fg">
                Autonomous Month-End Financial Close
              </h2>
              <p className="text-xs text-fg-secondary mt-1">
                Posts monthly team payroll, sweeps and settles all pending partner commissions, updates Net Profit &amp; Margin, and archives a Board CFO Close Packet on official letterhead.
              </p>
            </div>
            <ul className="space-y-1.5 text-xs text-fg-secondary pt-1">
              <li>• Entity: <strong className="text-fg">{activeCompany.domain || activeCompany.companyName}</strong></li>
              <li>• Currency: <strong className="text-fg">{activeCompany.currency}</strong></li>
              <li>• Audit Trail: <strong className="text-fg">SHA-256 Hash-Chained</strong></li>
            </ul>
          </div>

          <button
            type="button"
            disabled={runningId !== null}
            onClick={() => runAutomation("month_end_close", "Autonomous Month-End Financial Close")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover dark:bg-accent dark:text-canvas disabled:opacity-60 text-white py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{runningId === "month_end_close" ? "Closing Month…" : "Run Month-End Close"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
