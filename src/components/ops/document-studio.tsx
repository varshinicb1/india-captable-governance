"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Briefcase,
  Copy,
  Download,
  FileSignature,
  Landmark,
  Printer,
  RotateCcw,
  Save,
  Scale,
  Search,
  Trash2,
} from "lucide-react";
import type {
  CompanyLetterhead,
  HrEmployeeRecord,
  OpsDocCategory,
  OpsDocStatus,
  OpsDocumentRecord,
} from "@/lib/ops/store";
import { DOC_TEMPLATES } from "@/lib/ops/templates";
import { LetterheadSheet } from "./letterhead-sheet";
import { CompanySwitcher } from "./company-switcher";

interface DocumentStudioProps {
  letterhead: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialDocuments: OpsDocumentRecord[];
  employees: HrEmployeeRecord[];
}

const AGENT_TABS: Array<{ id: OpsDocCategory; label: string; subtitle: string; Icon: typeof Briefcase }> = [
  { id: "hr", label: "HR & People Agent", subtitle: "Offers, Payslips, POSH, Appraisals (IN & US)", Icon: Briefcase },
  { id: "cs", label: "Company Secretary / CorpSec", subtitle: "PAS-3, SH-6, DIR-12, DGCL §141(f), IRS 83(b)", Icon: Landmark },
  { id: "legal", label: "Legal Agreements Agent", subtitle: "NDA, MoU, MSA, PIIA, Intercompany IP, FAST", Icon: Scale },
];

const STATUS_BADGE: Record<OpsDocStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/20" },
  review: { label: "CA / CS / Counsel Review", cls: "bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/20" },
  signed: { label: "Signed & Sealed", cls: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/20" },
};

export function DocumentStudio({ letterhead, companies, initialDocuments, employees }: DocumentStudioProps) {
  const searchParams = useSearchParams();
  const requestedTemplate = searchParams.get("template");
  const requestedEmpId = searchParams.get("empId");
  const requestedPartner = searchParams.get("partner");
  const requestedCommissionPct = searchParams.get("commissionPct");

  const defaultForJurisdiction = useMemo(() => {
    const byId = DOC_TEMPLATES.find((t) => t.id === requestedTemplate);
    if (byId) return byId;
    return (
      DOC_TEMPLATES.find((t) => t.jurisdiction === letterhead.jurisdiction) ??
      DOC_TEMPLATES[0]!
    );
  }, [requestedTemplate, letterhead.jurisdiction]);

  const [activeAgent, setActiveAgent] = useState<OpsDocCategory>(defaultForJurisdiction.category);
  const [jurisdictionFilter, setJurisdictionFilter] = useState<"ALL" | "IN" | "US">(
    requestedTemplate ? "ALL" : letterhead.jurisdiction,
  );
  const [templateSearch, setTemplateSearch] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(defaultForJurisdiction.id);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(requestedEmpId ?? "");
  const [documents, setDocuments] = useState<OpsDocumentRecord[]>(initialDocuments);
  const [viewingVaultDoc, setViewingVaultDoc] = useState<OpsDocumentRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const template = useMemo(
    () => DOC_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? DOC_TEMPLATES[0]!,
    [selectedTemplateId],
  );

  const buildDefaults = (tplId: string, empId: string) => {
    const tpl = DOC_TEMPLATES.find((t) => t.id === tplId) ?? DOC_TEMPLATES[0]!;
    const emp = employees.find((e) => e.id === empId);
    const out: Record<string, string> = {};
    for (const f of tpl.fields) {
      out[f.key] = f.defaultValue ?? "";
    }
    if (emp) {
      if ("employeeName" in out) out.employeeName = emp.fullName;
      if ("grantee" in out) out.grantee = emp.fullName;
      if ("taxpayerName" in out) out.taxpayerName = emp.fullName;
      if ("empCode" in out) out.empCode = emp.employeeCode;
      if ("designation" in out) out.designation = emp.designation;
      if ("department" in out) out.department = emp.department;
      if ("annualCtc" in out) out.annualCtc = String(emp.annualCtcInr);
      if ("esopOptions" in out) out.esopOptions = String(emp.esopOptions);
      if ("options" in out) out.options = String(emp.esopOptions);
      if ("joiningDate" in out) out.joiningDate = emp.joiningDate;
      if ("startDate" in out) out.startDate = emp.joiningDate;
    }
    if (requestedPartner && "partner" in out) out.partner = requestedPartner;
    if (requestedCommissionPct && "commissionPct" in out) out.commissionPct = requestedCommissionPct;
    return out;
  };

  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    buildDefaults(defaultForJurisdiction.id, requestedEmpId ?? ""),
  );
  const [customBody, setCustomBody] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return DOC_TEMPLATES.filter((t) => {
      if (t.category !== activeAgent) return false;
      if (jurisdictionFilter !== "ALL" && t.jurisdiction !== "BOTH" && t.jurisdiction !== jurisdictionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.complianceTag.toLowerCase().includes(q)
      );
    });
  }, [activeAgent, jurisdictionFilter, templateSearch]);

  const renderedBody = useMemo(
    () => customBody ?? template.render(letterhead, fieldValues),
    [customBody, template, letterhead, fieldValues],
  );

  const switchAgent = (cat: OpsDocCategory) => {
    setActiveAgent(cat);
    const first =
      DOC_TEMPLATES.find(
        (t) =>
          t.category === cat &&
          (jurisdictionFilter === "ALL" || t.jurisdiction === "BOTH" || t.jurisdiction === jurisdictionFilter),
      ) ?? DOC_TEMPLATES.find((t) => t.category === cat);
    if (first) {
      setSelectedTemplateId(first.id);
      setFieldValues(buildDefaults(first.id, selectedEmployeeId));
      setCustomBody(null);
      setViewingVaultDoc(null);
    }
  };

  const switchTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    setFieldValues(buildDefaults(tplId, selectedEmployeeId));
    setCustomBody(null);
    setViewingVaultDoc(null);
  };

  const handleEmployeeAutofill = (empId: string) => {
    setSelectedEmployeeId(empId);
    setFieldValues(buildDefaults(selectedTemplateId, empId));
    setCustomBody(null);
    setViewingVaultDoc(null);
    const emp = employees.find((e) => e.id === empId);
    if (emp) toast.success(`Auto-filled fields from ${emp.fullName} (${emp.employeeCode}).`);
  };

  const activePreviewTitle = viewingVaultDoc ? viewingVaultDoc.title : template.name;
  const activePreviewBody = viewingVaultDoc ? viewingVaultDoc.bodyText : renderedBody;
  const activePreviewSub = viewingVaultDoc
    ? `VAULT · ${viewingVaultDoc.status.toUpperCase()}`
    : template.complianceTag.toUpperCase();

  const handleSaveToVault = async () => {
    setSaving(true);
    try {
      const counterparty =
        fieldValues.employeeName ||
        fieldValues.grantee ||
        fieldValues.taxpayerName ||
        fieldValues.counterparty ||
        fieldValues.partner ||
        fieldValues.client ||
        fieldValues.allottee ||
        fieldValues.consultant ||
        fieldValues.advisorName ||
        letterhead.companyName;

      const title = `${template.name} — ${counterparty}`;
      const res = await fetch("/api/ops/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: letterhead.id,
          category: template.category,
          docType: template.id,
          title,
          counterparty,
          bodyText: renderedBody,
        }),
      });
      const data = (await res.json()) as { document?: OpsDocumentRecord; error?: string };
      if (!res.ok || !data.document) throw new Error(data.error || "Could not save document.");
      setDocuments((prev) => [data.document!, ...prev]);
      toast.success(`Saved to ${letterhead.companyName} Document Vault.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save document.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: OpsDocStatus) => {
    setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d)));
    if (viewingVaultDoc?.id === id) setViewingVaultDoc((prev) => (prev ? { ...prev, status } : null));
    const res = await fetch("/api/ops/documents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const data = (await res.json().catch(() => ({}))) as { sealHash?: string | null };
    if (!res.ok) {
      toast.error("Failed to update status.");
    } else if (status === "signed") {
      toast.success(`Document signed & sealed (${data.sealHash ?? "SHA-256"}) — logged to Audit Ledger.`);
    } else {
      toast.success(`Marked document as ${STATUS_BADGE[status].label}.`);
    }
  };

  const handleDeleteWithUndo = async (doc: OpsDocumentRecord) => {
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    if (viewingVaultDoc?.id === doc.id) setViewingVaultDoc(null);

    const res = await fetch(`/api/ops/documents?id=${encodeURIComponent(doc.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setDocuments((prev) => [doc, ...prev]);
      toast.error("Could not delete document.");
      return;
    }

    toast("Document removed from vault.", {
      action: {
        label: "Undo",
        onClick: async () => {
          const restoreRes = await fetch("/api/ops/documents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              companyId: doc.companyId,
              category: doc.category,
              docType: doc.docType,
              title: doc.title,
              counterparty: doc.counterparty,
              bodyText: doc.bodyText,
              status: doc.status,
              createdBy: doc.createdBy,
            }),
          });
          const restored = (await restoreRes.json()) as { document?: OpsDocumentRecord };
          if (restoreRes.ok && restored.document) {
            setDocuments((prev) => [restored.document!, ...prev]);
            toast.success("Document restored to vault.");
          }
        },
      },
    });
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activePreviewBody);
    toast.success("Copied document text to clipboard.");
  };

  const handleDownloadWord = () => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${activePreviewTitle}</title><style>body{font-family:Georgia,serif;margin:40px;color:#0f1b16;line-height:1.6}h1{font-size:20px;margin:0;color:${letterhead.accentColor}}p.meta{font-size:11px;color:#555;border-bottom:2px solid ${letterhead.accentColor};padding-bottom:10px}pre{white-space:pre-wrap;font-family:Arial,sans-serif;font-size:12px;line-height:1.65;margin-top:24px}</style></head><body><h1>${letterhead.companyName}</h1><p class="meta">${letterhead.registeredAddress} · ${letterhead.email} · ${letterhead.cin} · ${letterhead.gstin}</p><pre>${activePreviewBody.replace(/</g, "&lt;")}</pre></body></html>`;
    const blob = new Blob([html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activePreviewTitle.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded editable Word (.doc) file with company header.");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-8 space-y-6">
      <CompanySwitcher companies={companies} activeCompany={letterhead} />

      {/* Header */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#047857] dark:text-[#10b981]">
            Company OS · 22 India &amp; US Compliance Templates
          </p>
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa] mt-1"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            HR, Company Secretary &amp; Legal Document Studio
          </h1>
          <p className="text-sm text-[#47524d] dark:text-[#a1a1aa] mt-1 max-w-2xl">
            Auto-stamped on your watermarked{" "}
            <Link
              href={`/letterhead?company=${encodeURIComponent(letterhead.id)}`}
              className="text-[#047857] dark:text-[#10b981] font-medium hover:underline"
            >
              {letterhead.companyName} ({letterhead.jurisdiction === "US" ? "🇺🇸 USA" : "🇮🇳 India"}) letterhead
            </Link>
            . Export to Print/PDF, Word (.doc), or Sign &amp; Seal into the SHA-256 Audit Ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Word (.doc)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSaveToVault}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] hover:bg-[#065f46] disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Saving…" : "Save to Vault"}</span>
          </button>
        </div>
      </div>

      {/* 3 Agent Switcher Cards */}
      <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-3">
        {AGENT_TABS.map(({ id, label, subtitle, Icon }) => {
          const active = activeAgent === id;
          const count = DOC_TEMPLATES.filter((t) => t.category === id).length;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchAgent(id)}
              className={`flex items-center gap-3.5 rounded-2xl p-4 border text-left transition cursor-pointer ${
                active
                  ? "bg-white dark:bg-[#141418] border-[#047857] shadow-xs"
                  : "bg-white/60 dark:bg-[#121215] border-black/[0.07] dark:border-white/[0.07] hover:border-black/20"
              }`}
            >
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                  active
                    ? "bg-[#047857] text-white"
                    : "bg-black/[0.05] dark:bg-white/[0.06] text-[#47524d] dark:text-[#a1a1aa]"
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0f1b16] dark:text-[#fafafa] truncate">{label}</p>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-[#6f7a74] shrink-0">
                    {count}
                  </span>
                </div>
                <p className="text-[11px] text-[#6f7a74] truncate mt-0.5">{subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split Builder + Watermarked Letterhead Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="no-print xl:col-span-5 surface-card rounded-2xl p-5 space-y-5">
          {/* Search + Jurisdiction Filter */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Template Library ({filteredTemplates.length})
              </label>
              <div className="inline-flex rounded-lg bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-[11px]">
                {(
                  [
                    ["ALL", "All"],
                    ["IN", "🇮🇳 India"],
                    ["US", "🇺🇸 USA"],
                  ] as const
                ).map(([code, lbl]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setJurisdictionFilter(code)}
                    className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                      jurisdictionFilter === code
                        ? "bg-white dark:bg-[#18181b] text-[#0f1b16] dark:text-white shadow-2xs"
                        : "text-[#6f7a74]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#8c8a84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
                placeholder="Search 83(b), POSH, PAS-3, DGCL, NDA, MoU, IP…"
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] pl-8 pr-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>

            <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-0.5">
              {filteredTemplates.map((tpl) => {
                const active = tpl.id === selectedTemplateId && !viewingVaultDoc;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => switchTemplate(tpl.id)}
                    className={`w-full text-left rounded-xl px-3.5 py-2.5 border transition cursor-pointer ${
                      active
                        ? "border-[#047857] bg-[#047857]/[0.06] dark:bg-[#10b981]/[0.12]"
                        : "border-black/[0.07] dark:border-white/[0.08] hover:border-black/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">{tpl.name}</p>
                      <span className="text-[10px] shrink-0">
                        {tpl.jurisdiction === "US" ? "🇺🇸" : tpl.jurisdiction === "IN" ? "🇮🇳" : "🇮🇳🇺🇸"}
                      </span>
                    </div>
                    <p className="text-[10.5px] font-mono text-[#047857] dark:text-[#10b981] mt-0.5">
                      {tpl.complianceTag}
                    </p>
                    <p className="text-[11px] text-[#6f7a74] mt-0.5 leading-snug">{tpl.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Auto-fill from Active Company HR Directory */}
          {employees.length > 0 && (
            <div className="space-y-1.5 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6f7a74]">
                Auto-fill from {letterhead.domain || letterhead.companyName} HR Roster
              </label>
              <select
                value={selectedEmployeeId}
                onChange={(e) => handleEmployeeAutofill(e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              >
                <option value="">— Manual entry —</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.employeeCode} · {e.designation})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Dynamic Template Variables */}
          <div className="space-y-3 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Document Parameters
              </span>
              {customBody !== null && (
                <button
                  type="button"
                  onClick={() => setCustomBody(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset edits
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {template.fields.map((f) => (
                <div key={f.key} className={template.fields.length <= 3 ? "sm:col-span-2" : ""}>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    {f.label}
                  </label>
                  <input
                    type="text"
                    value={fieldValues[f.key] ?? ""}
                    placeholder={f.placeholder}
                    onChange={(e) => {
                      setViewingVaultDoc(null);
                      setCustomBody(null);
                      setFieldValues((prev) => ({ ...prev, [f.key]: e.target.value }));
                    }}
                    className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Direct Clause Editor */}
          <div className="space-y-1.5 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6f7a74]">
              Edit Draft Clauses Directly
            </label>
            <textarea
              rows={6}
              value={renderedBody}
              onChange={(e) => {
                setViewingVaultDoc(null);
                setCustomBody(e.target.value);
              }}
              className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#faf9f6] dark:bg-[#18181b] p-3 text-xs font-mono leading-relaxed text-[#0f1b16] dark:text-[#fafafa]"
            />
          </div>
        </section>

        {/* Right: Live Watermarked Official Letterhead Preview */}
        <section className="xl:col-span-7 space-y-3">
          <div className="no-print flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <FileSignature className="h-3.5 w-3.5 text-[#047857]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6f7a74]">
                {viewingVaultDoc ? "Viewing Saved Vault Document" : "Live Watermarked Official Letterhead"}
              </span>
            </div>
            {viewingVaultDoc && (
              <button
                type="button"
                onClick={() => setViewingVaultDoc(null)}
                className="text-xs font-medium text-[#047857] hover:underline cursor-pointer"
              >
                Back to Active Draft
              </button>
            )}
          </div>
          <LetterheadSheet
            letterhead={letterhead}
            documentTitle={activePreviewTitle}
            documentSubtitle={activePreviewSub}
            bodyText={activePreviewBody}
            executionSeal={
              viewingVaultDoc?.status === "signed"
                ? `SL-${viewingVaultDoc.id.replace("doc_", "").toUpperCase()}-VERIFIED`
                : null
            }
          />
          <p className="no-print text-[11px] text-[#6f7a74] px-1">
            Compliance Disclosure: Templates follow India Companies Act 2013 / POSH Act and US Delaware DGCL / IRS §83(b) standards and require qualified CA/CS or US legal counsel sign-off prior to filing.
          </p>
        </section>
      </div>

      {/* Saved Corporate Document Vault */}
      <section className="no-print surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
            {letterhead.companyName} — Document Vault ({documents.length})
          </h2>
          <p className="text-xs text-[#6f7a74]">
            Entity-isolated archive with 1-click SHA-256 Sign &amp; Seal and Undo protection.
          </p>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-black/[0.12] dark:border-white/[0.12] p-8 text-center">
            <p className="text-sm font-medium text-[#0f1b16] dark:text-[#fafafa]">
              No documents archived for {letterhead.domain || letterhead.companyName} yet.
            </p>
            <p className="text-xs text-[#6f7a74] mt-1">
              Click <strong>Save to Vault</strong> above to archive your first watermarked document.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                  <th className="py-2.5 pr-4 font-semibold">Document</th>
                  <th className="py-2.5 px-3 font-semibold">Agent</th>
                  <th className="py-2.5 px-3 font-semibold">Counterparty</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {documents.map((doc) => {
                  const badge = STATUS_BADGE[doc.status];
                  return (
                    <tr key={doc.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => setViewingVaultDoc(doc)}
                          className="font-semibold text-[#0f1b16] dark:text-[#fafafa] hover:text-[#047857] text-left cursor-pointer"
                        >
                          {doc.title}
                        </button>
                        <p className="text-[10.5px] text-[#6f7a74] font-mono mt-0.5">
                          {new Date(doc.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </p>
                      </td>
                      <td className="py-3 px-3 uppercase font-mono text-[10.5px] text-[#47524d] dark:text-[#a1a1aa]">
                        {doc.category}
                      </td>
                      <td className="py-3 px-3 text-[#47524d] dark:text-[#a1a1aa]">{doc.counterparty}</td>
                      <td className="py-3 px-3">
                        <select
                          aria-label="Document status"
                          value={doc.status}
                          onChange={(e) => handleStatusChange(doc.id, e.target.value as OpsDocStatus)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${badge.cls} cursor-pointer`}
                        >
                          <option value="draft">Draft</option>
                          <option value="review">CA / CS / Counsel Review</option>
                          <option value="signed">Signed &amp; Sealed</option>
                        </select>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {doc.status !== "signed" && (
                          <button
                            type="button"
                            onClick={() => {
                              setViewingVaultDoc({ ...doc, status: "signed" });
                              void handleStatusChange(doc.id, "signed");
                            }}
                            className="rounded-lg bg-[#047857] hover:bg-[#065f46] text-white px-2.5 py-1 text-[11px] font-semibold mr-1.5 cursor-pointer"
                          >
                            Sign &amp; Seal
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewingVaultDoc(doc)}
                          className="rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2.5 py-1 text-[11px] font-medium hover:bg-black/[0.04] mr-1.5 cursor-pointer"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWithUndo(doc)}
                          aria-label="Delete document"
                          className="rounded-lg p-1.5 text-[#6f7a74] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
