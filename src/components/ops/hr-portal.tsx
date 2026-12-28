"use client";

import { postOnce } from "@/lib/client/post-once";
import { useMemo, useState } from "react";
import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { Field, Input, Modal, Select, useEscapeToClose } from "@/components/ui/primitives";
import Link from "next/link";
import { toast } from "sonner";
import {
  FileText,
  Plus,
  ReceiptIndianRupee,
  Search,
  Users,
  X,
} from "lucide-react";
import type { CompanyLetterhead, HrEmployeeRecord, HrPortalRole } from "@/lib/ops/store";
import { computeIndianMonthlyPayroll, computeUsMonthlyPayroll, fmtMoney } from "@/lib/ops/templates";
import { deductionsNote } from "@/lib/payroll/india";
import { cityFromAddress, stateFromAddress } from "@/lib/templates/context";
import { CompanySwitcher } from "./company-switcher";

/** This month and the eleven before it. A native month picker isn't offered by every browser. */
function lastMonths(thisMonth: string): { value: string; label: string }[] {
  const [year, month] = thisMonth.split("-").map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => {
    const day = new Date(Date.UTC(year, month - 1 - i, 1));
    return { value: day.toISOString().slice(0, 7), label: day.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) };
  });
}

export function HrPortal({
  activeCompany,
  companies,
  initialEmployees,
  canEdit,
  thisMonth,
}: {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialEmployees: HrEmployeeRecord[];
  /** Adding people and saving payroll estimates need more than reading the page. */
  canEdit: boolean;
  /** This month in India, like 2026-12. */
  thisMonth: string;
}) {
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>(initialEmployees);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  useEscapeToClose(modalOpen, () => setModalOpen(false));
  const [submitting, setSubmitting] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payMonth, setPayMonth] = useState(thisMonth);
  const isUs = activeCompany.jurisdiction === "US";
  const cur = activeCompany.currency;

  const place = { state: stateFromAddress(activeCompany.registeredAddress), city: cityFromAddress(activeCompany.registeredAddress) };
  const calcPay = (annual: number) =>
    isUs ? computeUsMonthlyPayroll(annual) : computeIndianMonthlyPayroll(annual, place);

  const savePayrollEstimate = async (): Promise<Refusal | void> => {
    setSubmitting(true);
    try {
      const res = await postOnce("/api/ops/hr/run-payroll", { companyId: activeCompany.id, payMonth });
      const data = (await res.json().catch(() => ({}))) as Refusal & { payMonth?: string };
      if (!res.ok) return data;
      setPayOpen(false);
      toast.success(`${data.payMonth} payroll estimate saved in documents.`);
    } finally {
      setSubmitting(false);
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

  const visibleEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q),
    );
  }, [employees, searchQuery]);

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

  const addEmployee = async (): Promise<Refusal | void> => {
    setSubmitting(true);
    try {
      const res = await postOnce("/api/ops/hr", {
          companyId: activeCompany.id,
          fullName,
          email,
          department,
          designation,
          portalRole,
          annualCtcInr: Number(annualCtcInr),
          esopOptions: Number(esopOptions),
          joiningDate,
        });
      const data = (await res.json().catch(() => ({}))) as Refusal & { employee?: HrEmployeeRecord };
      const added = data.employee;
      if (!res.ok || !added) return data;
      setEmployees((prev) => [...prev, added]);
      setModalOpen(false);
      setFullName("");
      setEmail("");
      setDesignation("");
      toast.success(`${added.fullName} added as ${added.employeeCode}.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page space-y-10">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="page-title text-fg">Team &amp; payroll</h1>
          <p className="mt-1 text-[13px] text-fg-muted">Pay figures here are estimates, not a payroll run.</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isUs && (
              <button type="button" onClick={() => setPayOpen(true)} className="btn btn-secondary btn-sm">Save a payroll estimate</button>
            )}
            <button type="button" onClick={() => setModalOpen(true)} className="btn btn-primary btn-sm">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              <span>Add employee</span>
            </button>
          </div>
        )}
      </div>

      {/* Executive Payroll & ESOP KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">
            Headcount
          </p>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {visibleEmployees.length}
          </p>
          <p className="text-xs text-fg-muted mt-1">
            On the payroll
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
            {isUs ? "US W-2 Federal · FICA · State · 401(k)" : deductionsNote(place.state)}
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
              Team and payroll
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
            <Link
              href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
              className="text-xs font-semibold text-accent hover:underline shrink-0"
            >
              Document Studio →
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="stack-table w-full text-left border-collapse text-xs">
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
                    <td data-label="Annual CTC" className="py-3.5 px-3 text-right font-num font-medium text-fg">
                      {fmtMoney(emp.annualCtcInr, cur)}
                    </td>
                    <td data-label="Monthly take-home" className="py-3.5 px-3 text-right font-num font-semibold text-accent">
                      {fmtMoney(pay.netPay, cur)}
                    </td>
                    <td data-label="Statutory deductions" className="py-3.5 px-3 text-right font-num text-fg-muted">
                      {fmtMoney(pay.totalDeductions, cur)}
                    </td>
                    <td data-label="ESOPs" className="py-3.5 px-3 text-right font-num text-fg">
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
                      {canEdit && (
                        <Link
                          href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${offerTpl}&empId=${encodeURIComponent(emp.id)}`}
                          className="btn btn-secondary btn-sm"
                        >
                          <FileText className="h-3 w-3" />
                          Offer
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visibleEmployees.length === 0 && (
            <p className="py-4 text-sm text-fg-muted">{employees.length === 0 ? "No one is on the team yet." : "No one matches that filter."}</p>
          )}
        </div>
      </section>

      <Modal open={payOpen} onOpenChange={setPayOpen} title="Save a payroll estimate" description="Saves one register for the month in your documents. Nothing is paid or posted.">
        <CheckedForm onSend={savePayrollEstimate} className="space-y-4">
          <Field label="Month" name="payMonth">
            <Select value={payMonth} onChange={(e) => setPayMonth(e.target.value)}>
              {lastMonths(thisMonth).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </Field>
          <button type="submit" disabled={submitting} className="btn btn-primary">{submitting ? "Saving…" : "Save estimate"}</button>
        </CheckedForm>
      </Modal>

      {/* Add Employee Modal */}
      {modalOpen && (
        <div
            className="overlay-enter fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
        >
          <div role="dialog" aria-modal="true" className="dialog-enter glass-solid max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-lg rounded-2xl p-6 space-y-5 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)]">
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

            <CheckedForm onSend={addEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field label="Full name" name="fullName" className="sm:col-span-2">
                <Input required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Kavya Subramanian" />
              </Field>
              <Field label="Work email" name="email">
                <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="kavya@company.in" />
              </Field>
              <Field label="Portal access role" name="portalRole">
                <Select value={portalRole} onChange={(e) => setPortalRole(e.target.value as HrPortalRole)}>
                  <option value="Employee">Employee</option>
                  <option value="HR Manager">HR Manager</option>
                  <option value="CA / CS">CA / CS</option>
                  <option value="Founder / Admin">Founder / admin</option>
                </Select>
              </Field>
              <Field label="Department" name="department">
                <Input required value={department} onChange={(e) => setDepartment(e.target.value)} />
              </Field>
              <Field label="Designation" name="designation">
                <Input required value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Product Engineer" />
              </Field>
              <Field label={`Annual CTC (${cur})`} name="annualCtcInr">
                <Input required type="number" min={0} step="any" value={annualCtcInr} onChange={(e) => setAnnualCtcInr(e.target.value)} className="font-num" />
              </Field>
              <Field label="ESOP options" name="esopOptions">
                <Input type="number" min={0} step="1" value={esopOptions} onChange={(e) => setEsopOptions(e.target.value)} className="font-num" />
              </Field>
              <Field label="Joining date" name="joiningDate" className="sm:col-span-2">
                <Input type="date" value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} className="font-num" />
              </Field>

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
            </CheckedForm>
          </div>
        </div>
      )}
    </div>
  );
}
