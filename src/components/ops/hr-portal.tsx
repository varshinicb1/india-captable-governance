"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useEscapeToClose } from "@/components/ui/primitives";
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
import { cityFromAddress, stateFromAddress } from "@/lib/templates/context";
import { CompanySwitcher } from "./company-switcher";

const ROLES: Array<{ role: HrPortalRole; badge: string; scope: string }> = [
  { role: "Founder / Admin", badge: "Full access", scope: "All salaries, ESOPs, onboarding & payroll" },
  { role: "HR Manager", badge: "People and payroll", scope: "Add employees, issue offers & monthly slips" },
  { role: "CA / CS", badge: "Statutory audit", scope: "Read-only payroll TDS/PF & ESOP register" },
  { role: "Employee", badge: "Self-service", scope: "Own payslip & ESOP only (peer salaries masked)" },
];

export function HrPortal({
  activeCompany,
  companies,
  initialEmployees,
  hasBooks = false,
}: {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialEmployees: HrEmployeeRecord[];
  hasBooks?: boolean;
}) {
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>(initialEmployees);
  const [activeRole, setActiveRole] = useState<HrPortalRole>("Founder / Admin");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  useEscapeToClose(modalOpen, () => setModalOpen(false));
  const [submitting, setSubmitting] = useState(false);
  const [runningPayroll, setRunningPayroll] = useState(false);
  const isUs = activeCompany.jurisdiction === "US";
  const cur = activeCompany.currency;

  const place = { state: stateFromAddress(activeCompany.registeredAddress), city: cityFromAddress(activeCompany.registeredAddress) };
  const calcPay = (annual: number) =>
    isUs ? computeUsMonthlyPayroll(annual) : computeIndianMonthlyPayroll(annual, place);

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
        financeTx?: unknown;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not run payroll.");
      toast.success(
        `Saved an estimate of ${data.payMonth} payroll for ${activeCompany.companyName} (${fmtMoney(data.totalGross ?? 0, cur)}, ${data.headcount} employees) to the Vault${data.financeTx ? " and the Finance page" : ""}.`,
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
    const pays = visibleEmployees.map((e) => calcPay(e.annualCtcInr));
    const monthlyGross = pays.reduce((sum, p) => sum + p.monthlyGross, 0);
    const monthlyStatutory = pays.reduce((sum, p) => sum + p.totalDeductions, 0);
    const monthlyNet = Math.max(0, monthlyGross - monthlyStatutory);
    const totalEsops = visibleEmployees.reduce((sum, e) => sum + e.esopOptions, 0);
    return { monthlyGross, monthlyNet, monthlyStatutory, totalEsops };
    // calcPay depends only on isUs and the company address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleEmployees, isUs, activeCompany.registeredAddress]);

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
    <div className="page space-y-10">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Compact Command Header + Inline RBAC Persona Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1
            className="page-title text-fg"
          >
            Team &amp; payroll
          </h1>
          <p className="text-xs text-fg-muted mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-brand shrink-0" />
            <span>
              <strong className="text-fg">{activeRole}:</strong> {activeRoleMeta.scope}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Preview what each role sees on this page. */}
          <span className="text-xs text-fg-muted" id="hr-preview-as">Preview as</span>
          <div role="group" aria-labelledby="hr-preview-as" className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.05] dark:border-white/[0.07] text-xs">
            {ROLES.map((r) => {
              const active = activeRole === r.role;
              return (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => setActiveRole(r.role)}
                  aria-pressed={active}
                  className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                    active
                      ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                      : "text-fg-secondary hover:text-fg"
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
                onClick={() => setModalOpen(true)}
                className="btn btn-primary btn-sm"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                <span>Add employee</span>
              </button>
            </>
          ) : (
            <span className="btn btn-secondary btn-sm">
              <Lock className="h-3 w-3" />
              Read-only
            </span>
          )}
        </div>
      </div>

      {/* Executive Payroll & ESOP KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">
            {canViewAllComp ? "Headcount" : "My profile"}
          </p>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {visibleEmployees.length}
          </p>
          <p className="text-xs text-fg-muted mt-1">
            {canViewAllComp ? "On the payroll" : "Self-service employee view"}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">
            Monthly gross payroll ({cur})
          </p>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {fmtMoney(totals.monthlyGross, cur)}
          </p>
          <p className="text-xs text-accent mt-1 font-num">
            Take-home: {fmtMoney(totals.monthlyNet, cur)}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">
            {isUs ? "Monthly Withholdings (Fed/FICA/401k)" : "Monthly Statutory (PF + PT + TDS)"}
          </p>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {fmtMoney(totals.monthlyStatutory, cur)}
          </p>
          <p className="text-xs text-fg-muted mt-1">
            {isUs ? "US W-2 Federal · FICA · State · 401(k)" : "EPF ₹1,800 cap · Karnataka PT · Est. TDS"}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">
            Allocated ESOP Options
          </p>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {totals.totalEsops.toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-fg-muted mt-1">Synced with Form SH-6 grant resolutions</p>
        </div>
      </div>

      {/* Employee Directory & Payroll Breakdown Table */}
      <section className="surface-card rounded-2xl p-6 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand" />
            <h2 className="text-base font-semibold text-fg">
              {activeRole === "Employee" ? "My employment and pay" : "Team and payroll"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {activeRole !== "Employee" && (
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter name, dept, ID…"
                  className="rounded-md border border-line bg-surface pl-8 pr-3 py-1.5 text-xs w-48 max-w-full"
                />
              </div>
            )}
            <Link
              href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
              className="text-xs font-semibold text-accent hover:underline shrink-0"
            >
              Document Studio →
            </Link>
          </div>
        </div>
        <p className="text-[13px] text-fg-secondary">
          Pay figures here are estimates, not a payroll run.
          {hasBooks ? " Nothing on this page is posted to this company's books." : ""}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b font-medium border-line text-xs text-fg-muted">
                <th className="py-2.5 pr-4 font-semibold">Employee</th>
                <th className="py-2.5 px-3 font-semibold">Role and team</th>
                <th className="py-2.5 px-3 text-right font-semibold">Annual CTC</th>
                <th className="py-2.5 px-3 text-right font-semibold">Monthly take-home</th>
                <th className="py-2.5 px-3 text-right font-semibold">Statutory deductions</th>
                <th className="py-2.5 px-3 text-right font-semibold">ESOPs</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleEmployees.map((emp) => {
                const pay = calcPay(emp.annualCtcInr);
                const slipTpl = isUs ? "hr-us-paystub" : "hr-payslip";
                const offerTpl = isUs ? "hr-us-offer-letter" : "hr-offer-letter";
                const eqTpl = isUs ? "cs-us-83b-election" : "cs-board-esop";
                return (
                  <tr key={emp.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-fg">{emp.fullName}</p>
                      <p className="text-xs text-fg-muted">
                        {emp.employeeCode} · {emp.email}
                      </p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-medium text-fg">{emp.designation}</p>
                      <p className="text-xs text-fg-muted">
                        {emp.department} · <span className="text-accent">{emp.portalRole}</span>
                      </p>
                    </td>
                    <td className="py-3.5 px-3 text-right font-num font-medium text-fg">
                      {fmtMoney(emp.annualCtcInr, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num font-semibold text-accent">
                      {fmtMoney(pay.netPay, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num text-fg-muted">
                      {fmtMoney(pay.totalDeductions, cur)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-num text-fg">
                      {emp.esopOptions.toLocaleString(cur === "USD" ? "en-US" : "en-IN")}
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                      <Link
                        href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${slipTpl}&empId=${encodeURIComponent(emp.id)}`}
                        className="btn btn-secondary btn-sm"
                      >
                        <ReceiptIndianRupee className="h-3 w-3" />
                        {isUs ? "Paystub" : "Payslip"}
                      </Link>
                      {canAddEmployee && (
                        <Link
                          href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${offerTpl}&empId=${encodeURIComponent(emp.id)}`}
                          className="btn btn-secondary btn-sm"
                        >
                          <FileText className="h-3 w-3" />
                          Offer
                        </Link>
                      )}
                      {activeRole === "CA / CS" && (
                        <Link
                          href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${eqTpl}&empId=${encodeURIComponent(emp.id)}`}
                          className="btn btn-secondary btn-sm"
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
        <div
            className="overlay-enter fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
        >
          <div role="dialog" aria-modal="true" className="dialog-enter glass-solid w-full max-w-lg rounded-2xl p-6 space-y-5 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-fg">
                  Onboard new employee
                </h3>
                <p className="text-xs text-fg-muted">
                  Assigns an employee code so you can issue offer letters and payslips on your letterhead.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-fg-muted hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Full name
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Kavya Subramanian"
                  className="field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Work email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="kavya@company.in"
                  className="field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Portal access role
                </label>
                <select
                  value={portalRole}
                  onChange={(e) => setPortalRole(e.target.value as HrPortalRole)}
                  className="field"
                >
                  <option value="Employee">Employee</option>
                  <option value="HR Manager">HR Manager</option>
                  <option value="CA / CS">CA / CS</option>
                  <option value="Founder / Admin">Founder / admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Department
                </label>
                <input
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Designation
                </label>
                <input
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Product Engineer"
                  className="field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Annual CTC (INR)
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  value={annualCtcInr}
                  onChange={(e) => setAnnualCtcInr(e.target.value)}
                  className="field font-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  ESOP Options
                </label>
                <input
                  type="number"
                  min={0}
                  value={esopOptions}
                  onChange={(e) => setEsopOptions(e.target.value)}
                  className="field font-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Joining date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="field font-num"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary btn-sm"
                >
                  {submitting ? "Adding…" : "Add to roster"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
