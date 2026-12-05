"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Network,
  Printer,
  Save,
  Search,
  Sparkles,
  Star,
} from "lucide-react";
import type { CompanyLetterhead, OpsDocumentRecord } from "@/lib/ops/store";
import type { OrgMember } from "@/lib/org/types";
import { DIRECTOR_ROLES } from "@/lib/org/types";
import {
  TEMPLATE_SHELVES,
  fieldVisible,
  lookup,
  parseTemplateFile,
  renderTemplate,
  templateLabels,
  type TemplateDef,
  type TemplateField,
  type TemplateIndexEntry,
} from "@/lib/templates/engine";
import { buildTemplateContext, cityFromAddress, initialValues, stateFromAddress } from "@/lib/templates/context";
import { runTemplateCalc } from "@/lib/templates/calcs";
import { LetterheadSheet } from "@/components/ops/letterhead-sheet";
import { sealFor } from "@/lib/templates/seal";
import { CompanySwitcher } from "@/components/ops/company-switcher";
import { countBlanks, docToPlainText, docToWordHtml, renderDocBody } from "./doc-body";
import { logGeneratedDocument } from "@/lib/audit/client";

/** Cap-table company the signed-in user can see; used when the letterhead has no company details yet. */
export interface CompanyProfile {
  id: string;
  name: string;
  cin: string;
  city: string;
  state: string;
  founderName: string;
}

interface Props {
  letterhead: CompanyLetterhead;
  companies: CompanyLetterhead[];
  org: OrgMember[];
  profiles?: CompanyProfile[];
}

interface CompanyDetails {
  name: string;
  cin: string;
  address: string;
  signatory: string;
  signatoryTitle: string;
}



const BASE = "/doc-templates";
const INPUT_CLASS =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted outline-none focus:ring-2 focus:ring-brand/35";
const PERSON_SUFFIXES = ["title", "din", "email", "address", "pan"] as const;
function profileDetails(p: CompanyProfile): CompanyDetails {
  return {
    name: p.name.replace(/\s*\(sample\)\s*$/i, ""),
    cin: p.cin,
    address: [p.city, p.state].filter(Boolean).join(", "),
    signatory: p.founderName,
    signatoryTitle: "Director",
  };
}

function normalise(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function matches(t: TemplateIndexEntry, q: string): number {
  if (!q) return 1;
  const words = normalise(q).split(" ").filter(Boolean);
  const hay = normalise([t.title, t.summary, t.law ?? "", ...(t.tags ?? [])].join(" "));
  const title = normalise(t.title);
  let score = 0;
  for (const w of words) {
    if (!hay.includes(w)) return 0;
    score += title.includes(w) ? 3 : (t.tags ?? []).some((tag) => normalise(tag).includes(w)) ? 2 : 1;
  }
  return score;
}

export function TemplateLibrary({ letterhead, companies, org, profiles = [] }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [index, setIndex] = useState<TemplateIndexEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [shelf, setShelf] = useState<string>("all");
  const openId = params.get("t");

  useEffect(() => {
    let alive = true;
    fetch(`${BASE}/index.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { templates: TemplateIndexEntry[] }) => alive && setIndex(d.templates))
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, []);

  const open = (id: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (id) sp.set("t", id);
    else sp.delete("t");
    router.push(`/templates${sp.toString() ? `?${sp}` : ""}`, { scroll: true });
  };

  const results = useMemo(() => {
    if (!index) return [];
    return index
      .map((t) => ({ t, s: matches(t, query) }))
      .filter(({ t, s }) => s > 0 && (shelf === "all" || t.shelf === shelf))
      .sort((a, b) => b.s - a.s || Number(b.t.popular ?? false) - Number(a.t.popular ?? false))
      .map(({ t }) => t);
  }, [index, query, shelf]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of index ?? []) c[t.shelf] = (c[t.shelf] ?? 0) + 1;
    return c;
  }, [index]);

  if (openId) {
    return (
      <Composer
        key={`${openId}-${letterhead.id}`}
        id={openId}
        letterhead={letterhead}
        org={org}
        profiles={profiles}
        onBack={() => open(null)}
      />
    );
  }

  const popular = (index ?? []).filter((t) => t.popular);
  const showPopular = !query && shelf === "all";

  return (
    <div className="page max-w-[1240px] space-y-7">
      <CompanySwitcher companies={companies} activeCompany={letterhead} />

      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="page-title text-fg">Templates</h1>
            <p className="text-sm text-fg-secondary mt-1 max-w-[62ch]">
              {index ? `${index.length} ready-to-sign documents` : "Ready-to-sign documents"} for {letterhead.companyName}:
              agreements, HR letters, board and shareholder resolutions, notices, minutes and policies. Pick one, answer a few
              questions, and it is drafted on your letterhead.
            </p>
          </div>
          <Link href={`/org?company=${encodeURIComponent(letterhead.id)}`} className="btn btn-secondary btn-sm">
            <Network className="h-3.5 w-3.5" />
            <span>Org chart and signatories</span>
          </Link>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-fg-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: NDA, commission, ESOP, allotment, resignation, revenue share…"
            aria-label="Search templates"
            className="glass-solid w-full rounded-2xl pl-11 pr-4 py-3 text-sm text-fg placeholder:text-fg-muted outline-none focus:ring-2 focus:ring-brand/40"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Shelves">
          {[{ id: "all", label: "All" }, ...TEMPLATE_SHELVES].map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={shelf === s.id}
              onClick={() => setShelf(s.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium border transition cursor-pointer ${
                shelf === s.id
                  ? "bg-fg text-canvas border-transparent"
                  : "border-line text-fg-secondary hover:text-fg hover:border-fg/30"
              }`}
            >
              {s.label}
              {s.id !== "all" && counts[s.id] ? <span className="ml-1.5 opacity-60 font-num">{counts[s.id]}</span> : null}
            </button>
          ))}
        </div>
      </header>

      {loadError && (
        <div className="surface-card rounded-xl p-5 text-sm text-fg-secondary">
          The template library could not be loaded. Check your connection and refresh the page.
        </div>
      )}

      {!index && !loadError && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" aria-busy="true">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="surface-card rounded-xl h-[118px] animate-pulse" />
          ))}
        </div>
      )}

      {index && showPopular && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-fg-muted flex items-center gap-1.5">
            <Star className="h-3.5 w-3.5" /> Most used
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {popular.slice(0, 8).map((t) => (
              <TemplateCard key={t.id} t={t} onOpen={() => open(t.id)} compact />
            ))}
          </div>
        </section>
      )}

      {index &&
        (results.length === 0 ? (
          <div className="surface-card rounded-xl p-6 text-sm text-fg-secondary">
            Nothing matches &ldquo;{query}&rdquo;. Try a simpler word, or start from{" "}
            <button type="button" className="text-brand font-medium hover:underline cursor-pointer" onClick={() => open("br-custom")}>
              a blank board resolution
            </button>
            .
          </div>
        ) : shelf === "all" && !query ? (
          TEMPLATE_SHELVES.filter((s) => counts[s.id]).map((s) => (
            <section key={s.id} className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-fg">{s.label}</h2>
                <span className="text-xs text-fg-muted">{s.blurb}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {results
                  .filter((t) => t.shelf === s.id)
                  .map((t) => (
                    <TemplateCard key={t.id} t={t} onOpen={() => open(t.id)} />
                  ))}
              </div>
            </section>
          ))
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {results.map((t) => (
              <TemplateCard key={t.id} t={t} onOpen={() => open(t.id)} />
            ))}
          </div>
        ))}

      <p className="text-xs text-fg-muted max-w-[80ch]">
        These templates are drafted for Indian companies and follow current law as we understand it. They are not legal
        advice. Have a CA, CS or lawyer review important documents before you sign or file them.
      </p>
    </div>
  );
}

function TemplateCard({ t, onOpen, compact = false }: { t: TemplateIndexEntry; onOpen: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="surface-card group rounded-xl p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-brand/50 outline-none"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
          <FileText className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg leading-snug break-words hyphens-auto">{t.title}</p>
          {!compact && <p className="text-xs text-fg-secondary mt-1 line-clamp-2">{t.summary}</p>}
          {t.law && <p className="text-[11px] text-fg-muted mt-1.5 truncate">{t.law}</p>}
        </div>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------ composer */

function Composer({
  id,
  letterhead: savedLetterhead,
  org,
  profiles,
  onBack,
}: {
  id: string;
  letterhead: CompanyLetterhead;
  org: OrgMember[];
  profiles: CompanyProfile[];
  onBack: () => void;
}) {
  const router = useRouter();
  const [tpl, setTpl] = useState<TemplateDef | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<OpsDocumentRecord | null>(null);
  const baseCtx = useMemo(() => buildTemplateContext(savedLetterhead, org), [savedLetterhead, org]);
  // A new workspace's letterhead has only a placeholder name. Fall back to the cap-table company the
  // user manages so the draft isn't headed "<Name>'s workspace" with no CIN or address.
  const letterheadBlank = !savedLetterhead.cin.trim() && !savedLetterhead.registeredAddress.trim();
  const [company, setCompany] = useState<CompanyDetails>(() => {
    const sig = baseCtx.signatory as Record<string, string>;
    const fromLetterhead: CompanyDetails = {
      name: savedLetterhead.companyName,
      cin: savedLetterhead.cin,
      address: savedLetterhead.registeredAddress,
      signatory: sig.name ?? "",
      signatoryTitle: sig.title ?? "",
    };
    if (letterheadBlank && profiles[0]) {
      const p = profileDetails(profiles[0]);
      return { ...p, signatory: fromLetterhead.signatory || p.signatory, signatoryTitle: fromLetterhead.signatoryTitle || p.signatoryTitle };
    }
    return fromLetterhead;
  });
  const [showCompany, setShowCompany] = useState(letterheadBlank);
  const letterhead = useMemo<CompanyLetterhead>(
    () => ({
      ...savedLetterhead,
      companyName: company.name || savedLetterhead.companyName,
      cin: company.cin,
      registeredAddress: company.address,
      signatoryName: company.signatory,
      signatoryTitle: company.signatoryTitle,
    }),
    [savedLetterhead, company],
  );
  const ctx = useMemo(() => {
    const c = baseCtx.company as Record<string, string>;
    const sig = baseCtx.signatory as Record<string, string>;
    return {
      ...baseCtx,
      company: {
        ...c,
        name: letterhead.companyName,
        cin: company.cin,
        address: company.address,
        corporateAddress: savedLetterhead.design?.corporateAddress || company.address,
        city: cityFromAddress(company.address),
        state: stateFromAddress(company.address),
      },
      signatory: { ...sig, name: company.signatory, title: company.signatoryTitle },
    };
  }, [baseCtx, company, letterhead.companyName, savedLetterhead.design?.corporateAddress]);
  const firstInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    const safe = /^[a-z0-9-]+$/.test(id);
    fetch(safe ? `${BASE}/t/${id}.md` : "data:,")
      .then((r) => (safe ? r : Promise.reject(new Error("bad id"))))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("missing"))))
      .then((raw) => {
        if (!alive) return;
        const t = parseTemplateFile(raw);
        setTpl(t);
        setValues(initialValues(t, ctx, (p) => lookup(ctx, p)));
      })
      .catch(() => alive && setError("That template couldn't be loaded."));
    return () => {
      alive = false;
    };
    // ctx is stable per company; reloading on it would discard typed values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const calc = useMemo(() => (tpl ? runTemplateCalc(tpl, values, ctx) : { values: {}, warnings: [] as string[] }), [tpl, values, ctx]);
  const rendered = useMemo(() => {
    if (!tpl) return { text: "", missing: [] as string[] };
    return renderTemplate(tpl.body, { ...ctx, ...values, ...calc.values }, templateLabels(tpl));
  }, [tpl, ctx, values, calc]);

  const text = edited ?? rendered.text;

  if (error) {
    return (
      <div className="page max-w-[900px] space-y-4">
        <button type="button" onClick={onBack} className="btn btn-secondary btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" /> All templates
        </button>
        <div className="surface-card rounded-xl p-6 text-sm text-fg-secondary">{error}</div>
      </div>
    );
  }
  if (!tpl) {
    return (
      <div className="page max-w-[1320px] grid grid-cols-1 xl:grid-cols-12 gap-5" aria-busy="true">
        <div className="xl:col-span-5 surface-card rounded-xl h-[520px] animate-pulse" />
        <div className="xl:col-span-7 surface-card rounded-xl h-[720px] animate-pulse" />
      </div>
    );
  }

  const visible = tpl.fields.filter((f) => fieldVisible(f, values));
  const basic = visible.filter((f) => !f.advanced);
  const advanced = visible.filter((f) => f.advanced);
  const requiredMissing = visible.filter((f) => f.required && !(values[f.key] ?? "").trim());
  const plain = docToPlainText(text, letterhead.companyName);
  const counterparty =
    values.cpName || values.personName || values.advisorName || values.grantee || values.director || values.person ||
    values.investor || values.licensorName || values.member || "";
  const title = counterparty ? `${tpl.title} — ${counterparty}` : tpl.title;

  const gaps = countBlanks(text);

  const setCompanyField = (next: CompanyDetails) => {
    setEdited(null);
    setSaved(null);
    setCompany(next);
  };

  const set = (key: string, v: string) => {
    setEdited(null);
    setSaved(null);
    setValues((prev) => ({ ...prev, [key]: v }));
  };

  const pickPerson = (key: string, name: string) => {
    const m = org.find((o) => o.fullName === name);
    setEdited(null);
    setSaved(null);
    setValues((prev) => {
      const next = { ...prev, [key]: name };
      if (m) {
        next[`${key}_title`] = m.designation;
        next[`${key}_din`] = m.din;
        next[`${key}_email`] = m.email;
        next[`${key}_address`] = m.address;
        next[`${key}_pan`] = m.pan;
      }
      return next;
    });
  };

  const save = async () => {
    if (requiredMissing.length) {
      toast.error(`Fill in: ${requiredMissing.map((f) => f.label).join(", ")}`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ops/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: letterhead.id,
          category: tpl.docCategory,
          docType: `tpl:${tpl.id}`,
          title,
          counterparty: counterparty || letterhead.companyName,
          bodyText: text,
        }),
      });
      const data = (await res.json()) as { document?: OpsDocumentRecord; error?: string };
      if (!res.ok || !data.document) throw new Error(data.error || "Couldn't save.");
      setSaved(data.document);
      toast.success("Saved to your document vault.", {
        action: { label: "Open vault", onClick: () => router.push(`/studio?company=${encodeURIComponent(letterhead.id)}`) },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const downloadWord = async () => {
    const html = docToWordHtml({
      title,
      text,
      companyName: letterhead.companyName,
      headerLine: [letterhead.registeredAddress, letterhead.cin && `CIN ${letterhead.cin}`, letterhead.email]
        .filter(Boolean)
        .join(" · "),
      accent: letterhead.design?.palette?.primary ?? letterhead.accentColor ?? "#1b2733",
    });
    const blob = new Blob(["﻿", html], { type: "application/msword" });
    try {
      await logGeneratedDocument({ kind: "template_document", title: title || "Document", format: "doc", content: blob });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download stopped.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(plain);
    toast.success("Copied.");
  };

  return (
    <div className="page max-w-[1320px] space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1 basis-[26rem]">
          <button type="button" onClick={onBack} className="btn btn-secondary btn-sm shrink-0" aria-label="Back to all templates">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Templates</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold leading-snug text-fg break-words">{tpl.title}</h1>
            {tpl.law && <p className="text-xs text-fg-muted break-words">{tpl.law}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={copy} className="btn btn-secondary btn-sm">
            <Copy className="h-3.5 w-3.5" /> <span>Copy</span>
          </button>
          <button type="button" onClick={downloadWord} className="btn btn-secondary btn-sm">
            <Download className="h-3.5 w-3.5" /> <span>Word</span>
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-secondary btn-sm">
            <Printer className="h-3.5 w-3.5" /> <span>PDF</span>
          </button>
          <button type="button" onClick={save} disabled={saving || !!saved} className="btn btn-primary btn-sm disabled:opacity-70">
            {saved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{saved ? "Saved" : saving ? "Saving…" : "Save to vault"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="@container no-print min-w-0 xl:col-span-5 surface-card rounded-xl p-4 sm:p-5 space-y-4">
          <p className="text-sm text-fg-secondary">{tpl.summary}</p>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
            {requiredMissing.length ? (
              <span className="rounded-full bg-due/12 text-due px-2.5 py-1 font-medium whitespace-nowrap">
                {requiredMissing.length} to fill in
              </span>
            ) : (
              <span className="rounded-full bg-pos/12 text-pos px-2.5 py-1 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                <Sparkles className="h-3 w-3" /> Ready
              </span>
            )}
            <span className="min-w-0 flex-1 basis-48 text-fg-muted">
              {gaps
                ? `${gaps} highlighted ${gaps === 1 ? "gap" : "gaps"} in the draft. Fill them here or print with blank lines.`
                : "Company details, signatory and dates are already filled in."}
            </span>
          </div>

          <div className="rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setShowCompany((s) => !s)}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left cursor-pointer"
              aria-expanded={showCompany}
            >
              <span className="min-w-0">
                <span className="block text-xs font-medium text-fg-secondary">Your company</span>
                <span className="block text-sm text-fg truncate">
                  {letterhead.companyName}
                  {company.cin ? ` · CIN ${company.cin}` : ""}
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-fg-muted transition ${showCompany ? "rotate-180" : ""}`} />
            </button>
            {showCompany && (
              <div className="border-t border-line p-3 space-y-3">
                {profiles.length > 0 && (
                  <label className="block">
                    <span className="block text-xs font-medium text-fg-secondary mb-1">Fill from a company you manage</span>
                    <select
                      className={INPUT_CLASS}
                      value=""
                      onChange={(e) => {
                        const p = profiles.find((x) => x.id === e.target.value);
                        if (p) setCompanyField(profileDetails(p));
                      }}
                    >
                      <option value="">Choose a company…</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3 [&>*]:min-w-0">
                  {(
                    [
                      ["name", "Company name"],
                      ["cin", "CIN / LLPIN"],
                      ["address", "Registered office address", true],
                      ["signatory", "Signatory name"],
                      ["signatoryTitle", "Signatory designation"],
                    ] as const
                  ).map(([k, label, wide]) => (
                    <label key={k} className={`block ${wide ? "@lg:col-span-2" : ""}`}>
                      <span className="block text-xs font-medium text-fg-secondary mb-1">{label}</span>
                      <input
                        className={INPUT_CLASS}
                        value={company[k]}
                        onChange={(e) => setCompanyField({ ...company, [k]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-fg-muted">
                  These apply to this document. To keep them for every document,{" "}
                  <Link href={`/letterhead?company=${encodeURIComponent(savedLetterhead.id)}`} className="text-brand hover:underline">
                    save them on your letterhead
                  </Link>
                  .
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3.5 [&>*]:min-w-0">
            {basic.map((f, i) => (
              <FieldInput
                key={f.key}
                field={f}
                value={values[f.key] ?? ""}
                org={org}
                onChange={(v) => set(f.key, v)}
                onPick={(v) => pickPerson(f.key, v)}
                inputRef={i === 0 ? firstInput : undefined}
              />
            ))}
          </div>

          {advanced.length > 0 && (
            <div className="border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg cursor-pointer"
                aria-expanded={showAdvanced}
              >
                <ChevronDown className={`h-3.5 w-3.5 transition ${showAdvanced ? "rotate-180" : ""}`} />
                More options ({advanced.length})
              </button>
              {showAdvanced && (
                <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3.5 [&>*]:min-w-0 mt-3">
                  {advanced.map((f) => (
                    <FieldInput
                      key={f.key}
                      field={f}
                      value={values[f.key] ?? ""}
                      org={org}
                      onChange={(v) => set(f.key, v)}
                      onPick={(v) => pickPerson(f.key, v)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          <details className="border-t border-line pt-3 group">
            <summary className="text-xs font-medium text-fg-secondary hover:text-fg cursor-pointer list-none inline-flex items-center gap-1">
              <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
              Edit the wording directly
            </summary>
            <textarea
              rows={14}
              value={text}
              onChange={(e) => {
                setSaved(null);
                setEdited(e.target.value);
              }}
              aria-label="Document text"
              className="mt-3 w-full rounded-lg border border-line bg-canvas p-3 text-xs font-mono leading-relaxed text-fg"
            />
            {edited !== null && (
              <button type="button" onClick={() => setEdited(null)} className="mt-1 text-xs text-brand hover:underline cursor-pointer">
                Undo my edits
              </button>
            )}
          </details>

          {tpl.filingNote && (
            <p className="text-xs rounded-lg bg-chart-2/10 text-fg-secondary p-3 leading-relaxed">{tpl.filingNote}</p>
          )}

          <DocumentGuidance tpl={tpl} warnings={calc.warnings} />
        </section>

        <section className="min-w-0 xl:col-span-7 xl:sticky xl:top-20 space-y-2">
          <LetterheadSheet
            letterhead={letterhead}
            documentTitle={tpl.title}
            documentSubtitle={tpl.law?.split("·")[0]?.trim().toUpperCase()}
            showSeal={sealFor(tpl.id, tpl.shelf)}
            bodyText={plain}
            renderBody={(sig) => renderDocBody(text, sig)}
          />
          <p className="no-print text-xs text-fg-muted px-1">
            Not legal advice. Review with a CA, CS or lawyer before you sign or file. Stamp duty depends on your State.
          </p>
        </section>
      </div>
    </div>
  );
}

/** What this document is and is not, when to get a professional, and law that is unsettled. Stated, not guessed. */
function DocumentGuidance({ tpl, warnings }: { tpl: TemplateDef; warnings: string[] }) {
  if (!warnings.length && !tpl.isNot && !tpl.review && !tpl.unsettled && !tpl.sources?.length) return null;
  return (
    <div className="border-t border-line pt-3 space-y-3 text-xs leading-relaxed">
      {warnings.length > 0 && (
        <div className="rounded-lg bg-due/10 p-3 text-fg">
          <p className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0 text-due" aria-hidden />
            Check before you issue this
          </p>
          <ul className="mt-1.5 list-disc pl-5 space-y-1 text-fg-secondary">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {tpl.isNot && (
        <p className="text-fg-secondary">
          <span className="font-medium text-fg">What this is not. </span>
          {tpl.isNot}
        </p>
      )}
      {tpl.unsettled && (
        <p className="text-fg-secondary">
          <span className="font-medium text-fg">Recent or unsettled law. </span>
          {tpl.unsettled}
        </p>
      )}
      {tpl.review && (
        <p className="text-fg-secondary">
          <span className="font-medium text-fg">When to get a CA, CS or lawyer. </span>
          {tpl.review}
        </p>
      )}
      {tpl.sources && tpl.sources.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer list-none inline-flex items-center gap-1 font-medium text-fg-secondary hover:text-fg">
            <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" aria-hidden />
            Sources this draft follows
          </summary>
          <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-fg-muted">
            {tpl.sources.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function FieldInput({
  field,
  value,
  org,
  onChange,
  onPick,
  inputRef,
}: {
  field: TemplateField;
  value: string;
  org: OrgMember[];
  onChange: (v: string) => void;
  onPick: (v: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const id = `f-${field.key}`;
  const base =
    "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted outline-none focus:ring-2 focus:ring-brand/35";
  // Long answers (e.g. "one 1-hour meeting a month and reasonable email…") get the full row instead of a cut-off half.
  const wide = field.type === "textarea" || (field.default ?? "").length > 28 || (field.placeholder ?? "").length > 36;
  const label = (
    <label htmlFor={id} className="block text-xs font-medium leading-snug text-fg-secondary mb-1">
      {field.label}
      {field.required && <span className="text-due"> *</span>}
    </label>
  );
  const help = field.help ? <p className="text-[11px] leading-snug text-fg-muted mt-1">{field.help}</p> : null;

  if (field.type === "toggle") {
    const on = !["", "no", "false", "0", "off"].includes(value.trim().toLowerCase());
    return (
      <div className="@lg:col-span-2 flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
        <span className="min-w-0 text-sm text-fg">{field.label}</span>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={on}
          onClick={() => onChange(on ? "no" : "yes")}
          className={`relative h-6 w-10 shrink-0 rounded-full transition cursor-pointer ${on ? "bg-brand" : "bg-fg/20"}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
        </button>
      </div>
    );
  }

  if (field.type === "select") {
    const opts = field.options ?? [];
    if (opts.length <= 3 && opts.every((o) => o.length <= 28)) {
      return (
        <div className="@lg:col-span-2">
          <span className="block text-xs font-medium text-fg-secondary mb-1">{field.label}</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={field.label}>
            {opts.map((o) => (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={value === o}
                onClick={() => onChange(o)}
                className={`max-w-full rounded-full px-3 py-1.5 text-left text-xs font-medium border transition cursor-pointer ${
                  value === o ? "bg-fg text-canvas border-transparent" : "border-line text-fg-secondary hover:text-fg"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
          {help}
        </div>
      );
    }
    return (
      <div className="@lg:col-span-2">
        {label}
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={base}>
          {opts.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        {help}
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div className="@lg:col-span-2">
        {label}
        <textarea
          id={id}
          rows={Math.min(6, Math.max(2, value.split("\n").length + 1))}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={base}
        />
        {help ?? ((field.default ?? "").includes("\n") || /one per line|one fact per line/i.test(field.placeholder ?? "") ? <p className="text-[11px] text-fg-muted mt-1">One item per line.</p> : null)}
      </div>
    );
  }

  if (field.type === "person") {
    const preferred = field.roles?.length
      ? org.filter((m) => field.roles!.some((r) => (r === "director" ? DIRECTOR_ROLES.includes(m.role) : m.role === r)))
      : org;
    const rest = org.filter((m) => !preferred.includes(m));
    const listId = `${id}-people`;
    return (
      <div className={wide ? "@lg:col-span-2" : ""}>
        {label}
        <input
          id={id}
          list={listId}
          value={value}
          placeholder={field.placeholder ?? (org.length ? "Pick from your org chart or type a name" : "Full name")}
          onChange={(e) => onPick(e.target.value)}
          className={base}
          autoComplete="off"
        />
        <datalist id={listId}>
          {[...preferred, ...rest].map((m) => (
            <option key={m.id} value={m.fullName}>
              {m.designation}
            </option>
          ))}
        </datalist>
        {help}
      </div>
    );
  }

  const inputType = field.type === "date" ? "date" : "text";
  const mode = field.type === "money" || field.type === "number" || field.type === "percent" ? "decimal" : undefined;
  return (
    <div className={wide ? "@lg:col-span-2" : ""}>
      {label}
      <div className="relative">
        {field.type === "money" && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">₹</span>}
        <input
          id={id}
          ref={inputRef}
          type={inputType}
          inputMode={mode}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={`${base} ${field.type === "money" ? "pl-7" : ""} ${field.type === "percent" ? "pr-8" : ""}`}
        />
        {field.type === "percent" && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">%</span>}
      </div>
      {field.type === "money" && value && <MoneyHint value={value} />}
      {help}
    </div>
  );
}

function MoneyHint({ value }: { value: string }) {
  const { text } = renderTemplate("{{v|money}} · {{v|words}}", { v: value });
  if (text.includes("[")) return null;
  return <p className="text-[11px] text-fg-muted mt-1 truncate">{text.trim()}</p>;
}
