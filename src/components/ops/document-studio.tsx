"use client";

import { useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/brand/RiveAsset";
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
import { sealFor } from "@/lib/templates/seal";
import { CompanySeal, sealPropsFromDesign } from "./company-seal";
import { OfficeStamp } from "./office-stamp";
import { resolveMark } from "@/lib/letterhead/design";
import { exportDocx, exportPdf, measureSignLayout, safeFileName, svgDataUrl } from "@/lib/letterhead/exporters";
import { CompanySwitcher } from "./company-switcher";
import { renderDocBody } from "@/components/templates/doc-body";
import { logGeneratedDocument } from "@/lib/audit/client";

interface DocumentStudioProps {
  letterhead: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialDocuments: OpsDocumentRecord[];
  employees: HrEmployeeRecord[];
}

const AGENT_TABS: Array<{ id: OpsDocCategory; label: string }> = [
  { id: "hr", label: "HR & People" },
  { id: "cs", label: "Company secretary" },
  { id: "legal", label: "Legal agreements" },
];

const STATUS_BADGE: Record<OpsDocStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-due/12 text-due dark:text-due border-due/20" },
  review: { label: "CA / CS Review", cls: "bg-chart-2/12 text-chart-2 dark:text-chart-2 border-chart-2/20" },
  signed: { label: "Signed & sealed", cls: "bg-pos/12 text-pos dark:text-pos border-pos/20" },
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
    // Countries without their own document set see every template (they are labelled IN / US).
    requestedTemplate ? "ALL" : letterhead.jurisdiction === "IN" || letterhead.jurisdiction === "US" ? (letterhead.jurisdiction as "IN" | "US") : "ALL",
  );
  const [templateSearch, setTemplateSearch] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(defaultForJurisdiction.id);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(requestedEmpId ?? "");
  const [documents, setDocuments] = useState<OpsDocumentRecord[]>(initialDocuments);
  const [viewingVaultDoc, setViewingVaultDoc] = useState<OpsDocumentRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [signerId, setSignerId] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const previewRef = useRef<HTMLElement>(null);
  const sealRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);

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

  // Seal only where the document type calls for it (share certificates, resolutions); never on payroll or HR letters.
  const docSeal = viewingVaultDoc ? undefined : sealFor(selectedTemplateId);

  const handleDownloadWord = async () => {
    try {
      const svg = (docSeal ?? letterhead.design.showSeal) ? sealRef.current?.querySelector("svg") : null;
      const mark = resolveMark(letterhead.design);
      const mSvg = mark ? markRef.current?.querySelector("svg") : null;
      await logGeneratedDocument({ kind: "studio_document", title: `${activePreviewTitle} (${letterhead.companyName})`, format: "docx" });
      await exportDocx(
        letterhead,
        {
          title: activePreviewTitle,
          body: activePreviewBody,
          signatoryId: signerId,
          sealPng: svg ? svgDataUrl(svg) : null,
          markPng: mSvg ? svgDataUrl(mSvg) : null,
          markPlacement: mark?.shape === "word" ? "top" : "signature",
          showSeal: docSeal ?? letterhead.design.showSeal,
          signLayout: measureSignLayout(previewRef.current?.querySelector<HTMLElement>("article") ?? null),
        },
        safeFileName(activePreviewTitle, "docx"),
      );
      toast.success("Word document downloaded with your letterhead.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the Word file.");
    }
  };

  const handleDownloadPdf = async () => {
    const node = previewRef.current?.querySelector<HTMLElement>("article");
    if (!node) return;
    setPdfBusy(true);
    try {
      await logGeneratedDocument({ kind: "studio_document", title: `${activePreviewTitle} (${letterhead.companyName})`, format: "pdf" });
      await exportPdf(node, letterhead.design.paper, safeFileName(activePreviewTitle, "pdf"), {
        runningHead: `${letterhead.companyName} · ${activePreviewTitle} (continued)`,
      });
      toast.success("PDF downloaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the PDF.");
    } finally {
      setPdfBusy(false);
    }
  };

  const signedCount = documents.filter((d) => d.status === "signed").length;

  return (
    <div className="page max-w-[1320px] space-y-8">
      <CompanySwitcher companies={companies} activeCompany={letterhead} />

      {/* Compact Single-Row Command Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            className="page-title text-fg"
          >
            Documents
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
                  ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                  : "text-fg-secondary"
              }`}
            >
              <FileSignature className="h-3.5 w-3.5 text-brand" />
              <span>Draft Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView("vault")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-medium transition cursor-pointer ${
                workspaceView === "vault"
                  ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                  : "text-fg-secondary"
              }`}
            >
              <Archive className="h-3.5 w-3.5 text-brand" />
              <span>Vault</span>
              <span className="font-num text-xs rounded-md bg-black/[0.06] dark:bg-white/[0.1] px-1.5 py-0.5">
                {documents.length}
              </span>
            </button>
          </div>

          <Link
            href={`/templates?company=${encodeURIComponent(letterhead.id)}`}
            className="btn btn-secondary btn-sm"
          >
            <FileSignature className="h-3.5 w-3.5" aria-hidden />
            <span>All templates</span>
          </Link>

          <Link
            href={`/letterhead?company=${encodeURIComponent(letterhead.id)}`}
            className="text-xs text-fg-muted hover:text-brand transition hidden xl:inline"
          >
            Edit letterhead &amp; watermark →
          </Link>
        </div>

        {/* Clean Action Bar */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="btn btn-secondary btn-sm"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadWord()}
            className="btn btn-secondary btn-sm"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Word</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={pdfBusy}
            className="btn btn-secondary btn-sm"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{pdfBusy ? "Making PDF…" : "PDF"}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-secondary btn-sm"
            aria-label="Print"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSaveToVault}
            disabled={saving}
            className="btn btn-primary btn-sm disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Saving…" : "Save to vault"}</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: DRAFT STUDIO WORKBENCH */}
      {workspaceView === "draft" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Clean 2-Step Tabs (Templates | Fill & Edit) */}
          <section className="no-print xl:col-span-5 surface-card rounded-lg overflow-hidden">
            {/* Step Switcher Header */}
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5 bg-canvas">
              <div className="inline-flex rounded-lg bg-black/[0.05] dark:bg-white/[0.07] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setBuilderTab("templates")}
                  className={`rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                    builderTab === "templates"
                      ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                      : "text-fg-secondary"
                  }`}
                >
                  1. Templates ({DOC_TEMPLATES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab("fields")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                    builderTab === "fields"
                      ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                      : "text-fg-secondary"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>2. Fill &amp; Edit</span>
                </button>
              </div>
              <span className="text-xs text-fg-muted tabular-nums">
                {letterhead.jurisdiction === "US" ? "US Letter" : "A4"}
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
                        className={`rounded-lg py-1.5 px-2 text-xs font-medium transition cursor-pointer truncate ${
                          active
                            ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                            : "text-fg-secondary hover:text-fg"
                        }`}
                      >
                        {tab.label.split(" ")[0]} <span className="font-num text-xs text-fg-muted">({cnt})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Search + Jurisdiction Filter */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={templateSearch}
                      onChange={(e) => setTemplateSearch(e.target.value)}
                      placeholder="Search 83(b), POSH, PAS-3, DGCL, NDA…"
                      className="w-full rounded-md border border-line bg-surface pl-8 pr-3 py-1.5 text-xs text-fg"
                    />
                  </div>
                  <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-xs shrink-0">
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
                            ? "bg-surface dark:bg-surface text-fg dark:text-white shadow-2xs"
                            : "text-fg-muted"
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
                            ? "border-brand bg-brand/[0.05] dark:bg-brand/[0.1]"
                            : "border-line hover:border-black/20"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => switchTemplate(tpl.id)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-fg">{tpl.name}</p>
                            <span className="text-xs shrink-0">
                              {tpl.jurisdiction === "US" ? "US" : tpl.jurisdiction === "IN" ? "IN" : "IN · US"}
                            </span>
                          </div>
                          <p className="text-xs text-fg-muted mt-0.5">
                            {tpl.complianceTag}
                          </p>
                        </button>
                        {active && (
                          <div className="mt-2 pt-2 border-t border-brand/15 flex items-center justify-between">
                            <span className="text-xs text-fg-secondary truncate pr-2">
                              {tpl.fields.length} editable parameters
                            </span>
                            <button
                              type="button"
                              onClick={() => setBuilderTab("fields")}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline shrink-0 cursor-pointer"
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
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-fg truncate">
                      {template.name}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {template.complianceTag}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBuilderTab("templates")}
                    className="text-xs font-medium text-fg-muted hover:text-fg shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                {employees.length > 0 && (
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-fg-muted">
                      Auto-fill from {letterhead.domain || letterhead.companyName} Roster
                    </label>
                    <select
                      value={selectedEmployeeId}
                      onChange={(e) => handleEmployeeAutofill(e.target.value)}
                      className="field"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {template.fields.map((f) => (
                    <div key={f.key} className={template.fields.length <= 3 ? "sm:col-span-2" : ""}>
                      <label className="block text-xs font-medium text-fg-secondary mb-1">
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
                        className="field"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-line">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-fg-muted">
                      Direct clause editor
                    </label>
                    {customBody !== null && (
                      <button
                        type="button"
                        onClick={() => setCustomBody(null)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline cursor-pointer"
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
                    className="w-full rounded-md border border-line bg-canvas p-3 text-xs font-mono leading-relaxed text-fg"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Right Panel: Sticky Live Watermarked Official Letterhead Preview */}
          <section ref={previewRef} className="xl:col-span-7 xl:sticky xl:top-20 space-y-2.5">
            {letterhead.design.signatories.length > 1 && (
              <div className="no-print flex justify-end">
                <select
                  value={signerId ?? letterhead.design.defaultSignatoryId ?? ""}
                  onChange={(e) => setSignerId(e.target.value)}
                  className="h-8 rounded-full border border-line bg-surface-solid/70 px-3 text-xs font-semibold text-fg cursor-pointer"
                  aria-label="Signed by"
                >
                  {letterhead.design.signatories.map((sg) => (
                    <option key={sg.id} value={sg.id}>
                      Signed by {sg.name || "unnamed"}{sg.title ? `, ${sg.title}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div ref={sealRef} aria-hidden="true" className="fixed -left-[9999px] top-0">
              <CompanySeal {...sealPropsFromDesign(letterhead.design, letterhead)} style={letterhead.design.sealStyle} size={240} />
            </div>
            <div ref={markRef} aria-hidden="true" className="fixed -left-[9999px] top-0">
              {(() => {
                const mark = resolveMark(letterhead.design);
                if (!mark) return null;
                const isUs = letterhead.jurisdiction === "US";
                return (
                  <OfficeStamp
                    label={mark.label}
                    sub={mark.sub}
                    shape={mark.shape}
                    color={mark.color}
                    companyName={letterhead.companyName}
                    date={letterhead.design.markDate ? new Date().toLocaleDateString(isUs ? "en-US" : "en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""}
                    role={letterhead.design.sealRole === "Authorised Signatory" ? undefined : letterhead.design.sealRole}
                    height={200}
                  />
                );
              })()}
            </div>
            <LetterheadSheet
              signatoryId={signerId}
              showSeal={docSeal}
              letterhead={letterhead}
              documentTitle={activePreviewTitle}
              documentSubtitle={activePreviewSub}
              bodyText={activePreviewBody}
              renderBody={
                /\[\[(sign|blank):|\n\|/.test(activePreviewBody) ? (sig) => renderDocBody(activePreviewBody, sig) : undefined
              }
              executionSeal={
                viewingVaultDoc?.status === "signed"
                  ? `SL-${viewingVaultDoc.id.replace("doc_", "").toUpperCase()}-VERIFIED`
                  : null
              }
            />
            <p className="no-print text-xs text-fg-muted px-1">
              Drafts, not legal advice. Payroll figures use the rules in force on 3 December 2026 and estimate income tax; have a CA, CS or lawyer check before you sign, pay or file. US templates are rough illustrations only.
            </p>
          </section>
        </div>
      ) : (
        /* VIEW 2: DEDICATED DOCUMENT VAULT & SIGNING WORKBENCH */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section className={`no-print ${viewingVaultDoc ? "xl:col-span-5" : "xl:col-span-12"} surface-card rounded-2xl p-6 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-fg">
                  {letterhead.companyName} — Document Vault
                </h2>
                <p className="text-xs text-fg-muted">
                  {documents.length} archived · {signedCount} SHA-256 signed &amp; sealed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkspaceView("draft")}
                className="btn btn-primary btn-sm"
              >
                + New Document
              </button>
            </div>

            {documents.length === 0 ? (
              <EmptyState kind="documents" title={`Nothing in the ${letterhead.domain || letterhead.companyName} vault yet`}>
                Draft a document and press <strong>Save to vault</strong> to keep a signed copy here.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b font-medium border-line text-xs text-fg-muted">
                      <th className="py-2 pr-3 font-semibold">Document</th>
                      <th className="py-2 px-2 font-semibold">Status</th>
                      <th className="py-2 pl-2 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {documents.map((doc) => {
                      const badge = STATUS_BADGE[doc.status];
                      return (
                        <tr key={doc.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                          <td className="py-3 pr-3">
                            <button
                              type="button"
                              onClick={() => setViewingVaultDoc(doc)}
                              className="font-semibold text-fg hover:text-brand text-left cursor-pointer"
                            >
                              {doc.title}
                            </button>
                            <p className="text-xs text-fg-muted mt-0.5">
                              {doc.category.toUpperCase()} · {doc.counterparty} ·{" "}
                              {new Date(doc.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                            </p>
                          </td>
                          <td className="py-3 px-2">
                            <select
                              aria-label="Document status"
                              value={doc.status}
                              onChange={(e) => handleStatusChange(doc.id, e.target.value as OpsDocStatus)}
                              className={`rounded-lg border px-2 py-1 text-xs font-medium ${badge.cls} cursor-pointer`}
                            >
                              <option value="draft">Draft</option>
                              <option value="review">CA / CS Review</option>
                              <option value="signed">Signed &amp; sealed</option>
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
                                className="btn btn-primary btn-sm mr-1"
                              >
                                Sign &amp; Seal
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setViewingVaultDoc(doc)}
                              className="btn btn-secondary btn-sm mr-1"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWithUndo(doc)}
                              aria-label="Delete document"
                              className="rounded-lg p-1.5 text-fg-muted hover:text-late hover:bg-late-soft dark:hover:bg-late-soft transition cursor-pointer"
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
                <span className="text-xs font-medium text-fg-muted">
                  Vault preview
                </span>
                <button
                  type="button"
                  onClick={() => setViewingVaultDoc(null)}
                  className="text-xs font-medium text-fg-muted hover:text-fg cursor-pointer"
                >
                  Close preview
                </button>
              </div>
              <LetterheadSheet
                letterhead={letterhead}
                documentTitle={viewingVaultDoc.title}
                documentSubtitle={`VAULT · ${viewingVaultDoc.status.toUpperCase()}`}
                bodyText={viewingVaultDoc.bodyText}
                renderBody={
                  /\[\[(sign|blank):|\n\|/.test(viewingVaultDoc.bodyText)
                    ? (sig) => renderDocBody(viewingVaultDoc.bodyText, sig)
                    : undefined
                }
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
