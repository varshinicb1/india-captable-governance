"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  ArrowRight,
  Copy,
  Download,
  FileSignature,
  Printer,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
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

const AGENT_TABS: Array<{ id: OpsDocCategory; label: string }> = [
  { id: "hr", label: "HR & People" },
  { id: "cs", label: "Company Secretary" },
  { id: "legal", label: "Legal Agreements" },
];

const STATUS_BADGE: Record<OpsDocStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/20" },
  review: { label: "CA / CS Review", cls: "bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/20" },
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

  const [workspaceView, setWorkspaceView] = useState<"draft" | "vault">("draft");
  const [builderTab, setBuilderTab] = useState<"templates" | "fields">(
    requestedTemplate || requestedEmpId || requestedPartner ? "fields" : "templates",
  );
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
    if (emp) toast.success(`Auto-filled from ${emp.fullName} (${emp.employeeCode}).`);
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
      toast.success(`Archived in ${letterhead.companyName} Document Vault.`);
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
      toast.success(`Signed & sealed (${data.sealHash ?? "SHA-256"}) — recorded in Audit Ledger.`);
    } else {
      toast.success(`Updated status to ${STATUS_BADGE[status].label}.`);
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

    toast("Removed from vault.", {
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
            toast.success("Restored to vault.");
          }
        },
      },
    });
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activePreviewBody);
    toast.success("Copied document text.");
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
    toast.success("Downloaded Word (.doc) file.");
  };

  const signedCount = documents.filter((d) => d.status === "signed").length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-4">
      <CompanySwitcher companies={companies} activeCompany={letterhead} />

      {/* Compact Single-Row Command Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            Document Studio
          </h1>

          {/* Top-Level Draft Studio vs Vault Switcher (Vault is 1-click away!) */}
          <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.05] dark:border-white/[0.07] text-xs">
            <button
              type="button"
              onClick={() => {
                setWorkspaceView("draft");
                setViewingVaultDoc(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-medium transition cursor-pointer ${
                workspaceView === "draft"
                  ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                  : "text-[#52525b] dark:text-[#a1a1aa]"
              }`}
            >
              <FileSignature className="h-3.5 w-3.5 text-[#047857]" />
              <span>Draft Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView("vault")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-medium transition cursor-pointer ${
                workspaceView === "vault"
                  ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                  : "text-[#52525b] dark:text-[#a1a1aa]"
              }`}
            >
              <Archive className="h-3.5 w-3.5 text-[#047857]" />
              <span>Vault</span>
              <span className="font-num text-[10.5px] rounded-md bg-black/[0.06] dark:bg-white/[0.1] px-1.5 py-0.5">
                {documents.length}
              </span>
            </button>
          </div>

          <Link
            href={`/letterhead?company=${encodeURIComponent(letterhead.id)}`}
            className="text-[11.5px] text-[#6f7a74] hover:text-[#047857] transition hidden xl:inline"
          >
            Edit letterhead &amp; watermark →
          </Link>
        </div>

        {/* Clean Action Bar */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-2.5 py-1.5 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-2.5 py-1.5 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>.doc</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-2.5 py-1.5 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSaveToVault}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 disabled:opacity-60 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Saving…" : "Save to Vault"}</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: DRAFT STUDIO WORKBENCH */}
      {workspaceView === "draft" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Clean 2-Step Tabs (Templates | Fill & Edit) */}
          <section className="no-print xl:col-span-5 surface-card rounded-lg overflow-hidden">
            {/* Step Switcher Header */}
            <div className="flex items-center justify-between border-b border-black/[0.07] dark:border-white/[0.08] px-4 py-2.5 bg-[#faf9f6] dark:bg-[#141418]">
              <div className="inline-flex rounded-lg bg-black/[0.05] dark:bg-white/[0.07] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setBuilderTab("templates")}
                  className={`rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                    builderTab === "templates"
                      ? "bg-white dark:bg-[#222226] text-[#0f1b16] dark:text-white shadow-2xs"
                      : "text-[#6f7a74]"
                  }`}
                >
                  1. Templates ({DOC_TEMPLATES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab("fields")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                    builderTab === "fields"
                      ? "bg-white dark:bg-[#222226] text-[#0f1b16] dark:text-white shadow-2xs"
                      : "text-[#6f7a74]"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>2. Fill &amp; Edit</span>
                </button>
              </div>
              <span className="text-[10.5px] font-mono text-[#6f7a74]">
                {letterhead.jurisdiction === "US" ? "US US Letter" : "IN A4"}
              </span>
            </div>

            {builderTab === "templates" ? (
              <div className="p-4 space-y-3.5">
                {/* Compact Agent Segmented Bar */}
                <div className="grid grid-cols-3 gap-1 rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-1">
                  {AGENT_TABS.map((tab) => {
                    const active = activeAgent === tab.id;
                    const cnt = DOC_TEMPLATES.filter((t) => t.category === tab.id).length;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => switchAgent(tab.id)}
                        className={`rounded-lg py-1.5 px-2 text-[11.5px] font-medium transition cursor-pointer truncate ${
                          active
                            ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                            : "text-[#52525b] dark:text-[#a1a1aa] hover:text-[#0f1b16]"
                        }`}
                      >
                        {tab.label.split(" ")[0]} <span className="font-num text-[10px] text-[#6f7a74]">({cnt})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Search + Jurisdiction Filter */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-[#8c8a84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={templateSearch}
                      onChange={(e) => setTemplateSearch(e.target.value)}
                      placeholder="Search 83(b), POSH, PAS-3, DGCL, NDA…"
                      className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] pl-8 pr-3 py-1.5 text-xs text-[#0f1b16] dark:text-[#fafafa]"
                    />
                  </div>
                  <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-[11px] shrink-0">
                    {(
                      [
                        ["ALL", "All"],
                        ["IN", "IN"],
                        ["US", "US"],
                      ] as const
                    ).map(([code, lbl]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setJurisdictionFilter(code)}
                        className={`rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                          jurisdictionFilter === code
                            ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                            : "text-[#6f7a74]"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clean Scannable Template List */}
                <div className="max-h-[470px] overflow-y-auto space-y-1.5 pr-0.5">
                  {filteredTemplates.map((tpl) => {
                    const active = tpl.id === selectedTemplateId && !viewingVaultDoc;
                    return (
                      <div
                        key={tpl.id}
                        className={`rounded-md px-3.5 py-2.5 border transition ${
                          active
                            ? "border-[#047857] bg-[#047857]/[0.05] dark:bg-[#10b981]/[0.1]"
                            : "border-black/[0.07] dark:border-white/[0.08] hover:border-black/20"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => switchTemplate(tpl.id)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">{tpl.name}</p>
                            <span className="text-[10px] shrink-0">
                              {tpl.jurisdiction === "US" ? "US" : tpl.jurisdiction === "IN" ? "IN" : "IN · US"}
                            </span>
                          </div>
                          <p className="text-[10.5px] font-mono text-[#047857] dark:text-[#10b981] mt-0.5">
                            {tpl.complianceTag}
                          </p>
                        </button>
                        {active && (
                          <div className="mt-2 pt-2 border-t border-[#047857]/15 flex items-center justify-between">
                            <span className="text-[10.5px] text-[#47524d] dark:text-[#a1a1aa] truncate pr-2">
                              {tpl.fields.length} editable parameters
                            </span>
                            <button
                              type="button"
                              onClick={() => setBuilderTab("fields")}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] dark:text-[#10b981] hover:underline shrink-0 cursor-pointer"
                            >
                              <span>Customize fields</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Tab 2: Dedicated Form Fields & Clause Editor */
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/[0.07] dark:border-white/[0.07]">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa] truncate">
                      {template.name}
                    </p>
                    <p className="text-[10.5px] font-mono text-[#047857] dark:text-[#10b981]">
                      {template.complianceTag}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBuilderTab("templates")}
                    className="text-[11px] font-medium text-[#6f7a74] hover:text-[#0f1b16] shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                {employees.length > 0 && (
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6f7a74]">
                      Auto-fill from {letterhead.domain || letterhead.companyName} Roster
                    </label>
                    <select
                      value={selectedEmployeeId}
                      onChange={(e) => handleEmployeeAutofill(e.target.value)}
                      className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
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
                        className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-black/[0.07] dark:border-white/[0.07]">
                  <div className="flex items-center justify-between">
                    <label className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6f7a74]">
                      Direct Clause Editor
                    </label>
                    {customBody !== null && (
                      <button
                        type="button"
                        onClick={() => setCustomBody(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857] hover:underline cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={8}
                    value={renderedBody}
                    onChange={(e) => {
                      setViewingVaultDoc(null);
                      setCustomBody(e.target.value);
                    }}
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-[#faf9f6] dark:bg-[#18181b] p-3 text-xs font-mono leading-relaxed text-[#0f1b16] dark:text-[#fafafa]"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Right Panel: Sticky Live Watermarked Official Letterhead Preview */}
          <section className="xl:col-span-7 xl:sticky xl:top-20 space-y-2.5">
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
            <p className="no-print text-[10.5px] text-[#6f7a74] px-1">
              Structured drafts follow India Companies Act 2013 / POSH Act and US Delaware DGCL / IRS §83(b) standards — review with qualified CA/CS or legal counsel prior to filing.
            </p>
          </section>
        </div>
      ) : (
        /* VIEW 2: DEDICATED DOCUMENT VAULT & SIGNING WORKBENCH */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section className={`no-print ${viewingVaultDoc ? "xl:col-span-5" : "xl:col-span-12"} surface-card rounded-lg p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                  {letterhead.companyName} — Document Vault
                </h2>
                <p className="text-xs text-[#6f7a74]">
                  {documents.length} archived · {signedCount} SHA-256 signed &amp; sealed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkspaceView("draft")}
                className="rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                + New Document
              </button>
            </div>

            {documents.length === 0 ? (
              <div className="rounded-md border border-dashed border-black/[0.12] dark:border-white/[0.12] p-10 text-center">
                <p className="text-sm font-medium text-[#0f1b16] dark:text-[#fafafa]">
                  No documents archived for {letterhead.domain || letterhead.companyName} yet.
                </p>
                <p className="text-xs text-[#6f7a74] mt-1">
                  Switch to Draft Studio and click <strong>Save to Vault</strong> to archive your first document.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                      <th className="py-2 pr-3 font-semibold">Document</th>
                      <th className="py-2 px-2 font-semibold">Status</th>
                      <th className="py-2 pl-2 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                    {documents.map((doc) => {
                      const badge = STATUS_BADGE[doc.status];
                      return (
                        <tr key={doc.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                          <td className="py-3 pr-3">
                            <button
                              type="button"
                              onClick={() => setViewingVaultDoc(doc)}
                              className="font-semibold text-[#0f1b16] dark:text-[#fafafa] hover:text-[#047857] text-left cursor-pointer"
                            >
                              {doc.title}
                            </button>
                            <p className="text-[10.5px] text-[#6f7a74] font-mono mt-0.5">
                              {doc.category.toUpperCase()} · {doc.counterparty} ·{" "}
                              {new Date(doc.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                            </p>
                          </td>
                          <td className="py-3 px-2">
                            <select
                              aria-label="Document status"
                              value={doc.status}
                              onChange={(e) => handleStatusChange(doc.id, e.target.value as OpsDocStatus)}
                              className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${badge.cls} cursor-pointer`}
                            >
                              <option value="draft">Draft</option>
                              <option value="review">CA / CS Review</option>
                              <option value="signed">Signed &amp; Sealed</option>
                            </select>
                          </td>
                          <td className="py-3 pl-2 text-right whitespace-nowrap">
                            {doc.status !== "signed" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setViewingVaultDoc({ ...doc, status: "signed" });
                                  void handleStatusChange(doc.id, "signed");
                                }}
                                className="rounded-lg bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-2.5 py-1 text-[11px] font-semibold mr-1 cursor-pointer"
                              >
                                Sign &amp; Seal
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setViewingVaultDoc(doc)}
                              className="rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2 py-1 text-[11px] font-medium hover:bg-black/[0.04] mr-1 cursor-pointer"
                            >
                              View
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

          {viewingVaultDoc && (
            <section className="xl:col-span-7 space-y-2">
              <div className="no-print flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6f7a74]">
                  Vault Preview
                </span>
                <button
                  type="button"
                  onClick={() => setViewingVaultDoc(null)}
                  className="text-xs font-medium text-[#6f7a74] hover:text-[#0f1b16] cursor-pointer"
                >
                  Close preview
                </button>
              </div>
              <LetterheadSheet
                letterhead={letterhead}
                documentTitle={viewingVaultDoc.title}
                documentSubtitle={`VAULT · ${viewingVaultDoc.status.toUpperCase()}`}
                bodyText={viewingVaultDoc.bodyText}
                executionSeal={
                  viewingVaultDoc.status === "signed"
                    ? `SL-${viewingVaultDoc.id.replace("doc_", "").toUpperCase()}-VERIFIED`
                    : null
                }
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
