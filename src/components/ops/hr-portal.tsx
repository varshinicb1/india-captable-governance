"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  FileText,
  Lock,
  Play,
  Plus,
  ReceiptIndianRupee,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { CompanyLetterhead, HrEmployeeRecord, HrPortalRole } from "@/lib/ops/store";
import { computeIndianMonthlyPayroll, computeUsMonthlyPayroll, fmtMoney } from "@/lib/ops/templates";
import { CompanySwitcher } from "./company-switcher";

const ROLES: Array<{ role: HrPortalRole; badge: string; scope: string }> = [
  { role: "Founder / Admin", badge: "Full Access", scope: "All salaries, ESOPs, onboarding & payroll" },
  { role: "HR Manager", badge: "People & Payroll", scope: "Add employees, issue offers & monthly slips" },
  { role: "CA / CS", badge: "Statutory Audit", scope: "Read-only payroll TDS/PF & ESOP register" },
  { role: "Employee", badge: "Self-Service", scope: "Own payslip & ESOP only (peer salaries masked)" },
];

export function HrPortal({
  activeCompany,
  companies,
  initialEmployees,
}: {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialEmployees: HrEmployeeRecord[];
}) {
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>(initialEmployees);
  const [activeRole, setActiveRole] = useState<HrPortalRole>("Founder / Admin");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runningPayroll, setRunningPayroll] = useState(false);
  const isUs = activeCompany.jurisdiction === "US";
  const cur = activeCompany.currency;

  const calcPay = (annual: number) =>
    isUs ? computeUsMonthlyPayroll(annual) : computeIndianMonthlyPayroll(annual);

  const handleRunMonthlyPayroll = async () => {
    setRunningPayroll(true);
    try {
      const res = await fetch("/api/ops/hr/run-payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: activeCompany.id }),
      });
      const data = (await res.json()) as {
        payMonth?: string;
        totalGross?: number;
        headcount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not run payroll.");
      toast.success(
        `Posted ${data.payMonth} payroll (${fmtMoney(data.totalGross ?? 0, cur)} across ${data.headcount} employees) for ${activeCompany.companyName} to Finance Ledger & Vault.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to run payroll.");
    } finally {
      setRunningPayroll(false);
    }
  };

  // Add Employee form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [designation, setDesignation] = useState("");
  const [portalRole, setPortalRole] = useState<HrPortalRole>("Employee");
  const [annualCtcInr, setAnnualCtcInr] = useState("1800000");
  const [esopOptions, setEsopOptions] = useState("10000");
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));

  const canAddEmployee = activeRole === "Founder / Admin" || activeRole === "HR Manager";
  const canViewAllComp = activeRole !== "Employee";

  const visibleEmployees = useMemo(() => {
    const base =
      activeRole !== "Employee"
        ? employees
        : employees.filter((e) => e.portalRole === "Employee").slice(0, 1);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q),
    );
  }, [employees, activeRole, searchQuery]);

  const totals = useMemo(() => {
    const monthlyGross = visibleEmployees.reduce(
      (sum, e) => sum + (isUs ? computeUsMonthlyPayroll(e.annualCtcInr) : computeIndianMonthlyPayroll(e.annualCtcInr)).monthlyGross,
      0,
    );
    const monthlyNet = visibleEmployees.reduce(
      (sum, e) => sum + (isUs ? computeUsMonthlyPayroll(e.annualCtcInr) : computeIndianMonthlyPayroll(e.annualCtcInr)).netPay,
      0,
    );
    const monthlyStatutory = visibleEmployees.reduce(
      (sum, e) => sum + (isUs ? computeUsMonthlyPayroll(e.annualCtcInr) : computeIndianMonthlyPayroll(e.annualCtcInr)).totalDeductions,
      0,
    );
    const totalEsops = visibleEmployees.reduce((sum, e) => sum + e.esopOptions, 0);
    return { monthlyGross, monthlyNet, monthlyStatutory, totalEsops };
  }, [visibleEmployees, isUs]);

  const handleAddEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany.id,
          fullName,
          email,
          department,
          designation,
          portalRole,
          annualCtcInr: Number(annualCtcInr),
          esopOptions: Number(esopOptions),
          joiningDate,
        }),
      });
      const data = (await res.json()) as { employee?: HrEmployeeRecord; error?: string };
      if (!res.ok || !data.employee) throw new Error(data.error || "Could not add employee.");
      setEmployees((prev) => [...prev, data.employee!]);
      setModalOpen(false);
      setFullName("");
      setEmail("");
      setDesignation("");
      toast.success(`Added ${data.employee.fullName} (${data.employee.employeeCode}) to HR directory.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add employee.");
    } finally {
      setSubmitting(false);
    }
  };

  const activeRoleMeta = ROLES.find((r) => r.role === activeRole) ?? ROLES[0]!;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Compact Command Header + Inline RBAC Persona Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            HR, Payroll &amp; ESOP Portal
          </h1>
          <p className="text-xs text-[#6f7a74] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#047857] shrink-0" />
            <span>
              <strong className="text-[#0f1b16] dark:text-[#fafafa]">{activeRole}:</strong> {activeRoleMeta.scope}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Compact Inline RBAC Segmented Control */}
          <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.05] dark:border-white/[0.07] text-[11.5px]">
            {ROLES.map((r) => {
              const active = activeRole === r.role;
              return (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => setActiveRole(r.role)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                    active
                      ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                      : "text-[#52525b] dark:text-[#a1a1aa] hover:text-[#0f1b16]"
                  }`}
                >
                  {r.role.replace(" / Admin", "")}
                </button>
              );
            })}
          </div>

          {canAddEmployee ? (
            <>
              <button
                type="button"
                onClick={handleRunMonthlyPayroll}
                disabled={runningPayroll}
                className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:border-[#047857] text-[#0f1b16] dark:text-[#fafafa] px-3 py-1.5 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 text-[#047857]" />
                <span>{runningPayroll ? "Posting…" : "Run Payroll"}</span>
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Employee</span>
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.08] dark:border-white/[0.1] bg-white/70 dark:bg-[#18181b] px-3 py-1.5 text-[11px] font-medium text-[#6f7a74]">
              <Lock className="h-3 w-3" />
              Read-only
            </span>
          )}
        </div>
      </div>

      {/* Executive Payroll & ESOP KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">
            {canViewAllComp ? "Active Headcount" : "My Profile"}
          </p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {visibleEmployees.length}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1">
            {canViewAllComp ? "Full-time Indian payroll roster" : "Self-service employee view"}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">
            Monthly Gross Payroll ({cur})
          </p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {fmtMoney(totals.monthlyGross, cur)}
          </p>
          <p className="text-[11px] text-[#047857] dark:text-[#10b981] mt-1 font-num">
            Net Disbursal: {fmtMoney(totals.monthlyNet, cur)}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">
            {isUs ? "Monthly Withholdings (Fed/FICA/401k)" : "Monthly Statutory (PF + PT + TDS)"}
          </p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {fmtMoney(totals.monthlyStatutory, cur)}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1">
            {isUs ? "US W-2 Federal · FICA · State · 401(k)" : "EPF ₹1,800 cap · Karnataka PT · Est. TDS"}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">
            Allocated ESOP Options
          </p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {totals.totalEsops.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1">Synced with Form SH-6 grant resolutions</p>
        </div>
      </div>

      {/* Employee Directory & Payroll Breakdown Table */}
      <section className="surface-card rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#047857]" />
            <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
              {activeRole === "Employee" ? "My Employment & Payroll Record" : "Team Directory & Payroll Breakdown"}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {activeRole !== "Employee" && (
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#8c8a84] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter name, dept, ID…"
                  className="rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] pl-8 pr-3 py-1.5 text-xs w-48"
                />
              </div>
            )}
            <Link
              href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
              className="text-xs font-semibold text-[#047857] dark:text-[#10b981] hover:underline shrink-0"
            >
              Document Studio →
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                <th className="py-2.5 pr-4 font-semibold">Employee</th>
                <th className="py-2.5 px-3 font-semibold">Role &amp; Dept</th>
                <th className="py-2.5 px-3 text-right font-semibold">Annual CTC</th>
                <th className="py-2.5 px-3 text-right font-semibold">Monthly Net</th>
                <th className="py-2.5 px-3 text-right font-semibold">PF + PT + TDS</th>
                <th className="py-2.5 px-3 text-right font-semibold">ESOPs</th>
                <th className="py-2.5 pl-3 text-right font-semibold">1-Click Docs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {visibleEmployees.map((emp) => {
                const pay = calcPay(emp.annualCtcInr);
                const slipTpl = isUs ? "hr-us-paystub" : "hr-payslip";
                const offerTpl = isUs ? "hr-us-offer-letter" : "hr-offer-letter";
                const eqTpl = isUs ? "cs-us-83b-election" : "cs-board-esop";
                return (
                  <tr key={emp.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-[#0f1b16] dark:text-[#fafafa]">{emp.fullName}</p>
                      <p className="text-[10.5px] text-[#6f7a74] font-mono">
                        {emp.employeeCode} · {emp.email}
                      </p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-medium text-[#0f1b16] dark:text-[#fafafa]">{emp.designation}</p>
                      <p className="text-[10.5px] text-[#6f7a74]">
                        {emp.department} · <span className="text-[#047857] dark:text-[#10b981]">{emp.portalRole}</span>
                      </p>
                    </td>
                    <td className="py-3.5 px-3 text-right font-num font-medium text-[#0f1b16] dark:text-[#fafafa]">
                      {fmtMoney(emp.annualCtcInr, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num font-semibold text-[#047857] dark:text-[#10b981]">
                      {fmtMoney(pay.netPay, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num text-[#6f7a74]">
                      {fmtMoney(pay.totalDeductions, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num text-[#0f1b16] dark:text-[#fafafa]">
                      {emp.esopOptions.toLocaleString("en-US")}
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                      <Link
                        href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${slipTpl}&empId=${encodeURIComponent(emp.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2.5 py-1 text-[11px] font-medium hover:border-[#047857] hover:text-[#047857] transition"
                      >
                        <ReceiptIndianRupee className="h-3 w-3" />
                        {isUs ? "Paystub" : "Payslip"}
                      </Link>
                      {canAddEmployee && (
                        <Link
                          href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${offerTpl}&empId=${encodeURIComponent(emp.id)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2.5 py-1 text-[11px] font-medium hover:border-[#047857] hover:text-[#047857] transition"
                        >
                          <FileText className="h-3 w-3" />
                          Offer
                        </Link>
                      )}
                      {activeRole === "CA / CS" && (
                        <Link
                          href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${eqTpl}&empId=${encodeURIComponent(emp.id)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2.5 py-1 text-[11px] font-medium hover:border-[#047857] hover:text-[#047857] transition"
                        >
                          <FileText className="h-3 w-3" />
                          {isUs ? "83(b)" : "ESOP Res."}
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Employee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-lg rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                  Onboard New Employee
                </h3>
                <p className="text-xs text-[#6f7a74]">
                  Auto-assigns employee code and enables 1-click letterhead offers &amp; payslips.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#6f7a74] hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Full Name
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Kavya Subramanian"
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Work Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="kavya@company.in"
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Portal Access Role
                </label>
                <select
                  value={portalRole}
                  onChange={(e) => setPortalRole(e.target.value as HrPortalRole)}
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                >
                  <option value="Employee">Employee</option>
                  <option value="HR Manager">HR Manager</option>
                  <option value="CA / CS">CA / CS</option>
                  <option value="Founder / Admin">Founder / Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Department
                </label>
                <input
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Designation
                </label>
                <input
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Product Engineer"
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Annual CTC (INR)
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  value={annualCtcInr}
                  onChange={(e) => setAnnualCtcInr(e.target.value)}
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  ESOP Options
                </label>
                <input
                  type="number"
                  min={0}
                  value={esopOptions}
                  onChange={(e) => setEsopOptions(e.target.value)}
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Joining Date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {submitting ? "Adding…" : "Add to Roster"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
