"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CircleAlert,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  Network,
  Plus,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OrgMember } from "@/lib/org/types";
import { prepareLogo } from "@/lib/letterhead/image-tools";
import { extractLogoColors } from "@/lib/letterhead/extract-logo-colors";
import type { PaletteSuggestion } from "@/lib/letterhead/palette";
import { checkGstin, checkPan, panFromGstin } from "@/lib/letterhead/india-ids";
import { decodeIdentity, gstinMatchesPan, mergeIdentities, nameSuffixHint } from "@/lib/onboarding/identity";
import { kitFor, renderKitDocument, type KitDocument, type KitFounder, type KitInput } from "@/lib/onboarding/kit";
import type { CalendarItem } from "@/lib/onboarding/kit-files";
import { parseTemplateFile, type TemplateDef } from "@/lib/templates/engine";
import { buildTemplateContext } from "@/lib/templates/context";
import { CompanySeal, sealPropsFromDesign } from "@/components/ops/company-seal";
import { LetterheadSheet } from "@/components/ops/letterhead-sheet";
import { renderDocBody } from "@/components/templates/doc-body";
import { svgMarkup, downloadBlob } from "@/lib/letterhead/exporters";
import { cn } from "@/components/ui/primitives";
import { logGeneratedDocument } from "@/lib/audit/client";

type Kind = "founder" | "practice";

interface Props {
  kind: Kind;
  letterhead: CompanyLetterhead;
  org: OrgMember[];
  userName: string;
  userEmail: string;
  firmName: string;
  hasKit: boolean;
}

interface PersonRow extends KitFounder {
  key: string;
  din: string;
  email: string;
  signatory: boolean;
}

interface ClientRow {
  name: string;
  id: string;
  email: string;
  status: "ready" | "error" | "adding" | "added" | "skipped";
  note: string;
}

const STEPS: Record<Kind, string[]> = {
  founder: ["Logo", "Company", "People", "Your kit"],
  practice: ["Logo", "Firm", "Clients", "Your kit"],
};

/** Same look as the shared Input; the "field" class picks up the glass styling where the design system defines it. */
const FIELD =
  "field w-full min-w-0 rounded-lg border border-line bg-surface h-10 sm:h-9 px-3 text-[14px] sm:text-[13px] text-fg placeholder:text-fg-faint transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-fg/40 focus:outline-none focus:ring-3 focus:ring-fg/[0.07]";

const rid = () => Math.random().toString(36).slice(2, 9);
const TEMPLATE_BASE = "/doc-templates/t";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** "Name, CIN/GSTIN, email" per line, or a pasted spreadsheet (tabs). The first row may be a header. */
export function parseClientLines(raw: string): ClientRow[] {
  const rows: ClientRow[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const cells = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, "").trim());
    if (!cells[0] || /^(name|company|client)/i.test(cells[0])) continue;
    const name = cells[0];
    const id = cells.find((c, i) => i > 0 && decodeIdentity(c).source && decodeIdentity(c).source !== "pan") ?? "";
    const email = cells.find((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) ?? "";
    const idCell = cells[1] ?? "";
    const bad = idCell && !id && !/@/.test(idCell);
    rows.push({
      name,
      id,
      email,
      status: name.length < 2 || bad ? "error" : "ready",
      note: name.length < 2 ? "Name is too short" : bad ? `“${idCell}” isn't a CIN or GSTIN` : id ? decodeIdentity(id).note : "No CIN yet: add it later",
    });
  }
  return rows.slice(0, 200);
}

export function SetupWizard({ kind, letterhead: initialLh, org: initialOrg, userName, userEmail, firmName, hasKit }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [lh, setLh] = useState<CompanyLetterhead>(initialLh);
  const [suggestions, setSuggestions] = useState<PaletteSuggestion[]>([]);
  const [paletteId, setPaletteId] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);

  // Company / firm. Indian identifiers (CIN, GSTIN, PAN, PIN code) only for an Indian profile; other countries
  // get the neutral fields and their pack's rules.
  const india = initialLh.jurisdiction === "IN";
  const isNamePlaceholder = !initialLh.cin && !initialLh.registeredAddress;
  const [name, setName] = useState(initialLh.companyName || firmName);
  const [idNumber, setIdNumber] = useState(initialLh.cin || initialLh.design.llpin || "");
  const [gstin, setGstin] = useState(initialLh.gstin);
  const [pan, setPan] = useState(initialLh.design.pan);
  const [address, setAddress] = useState(initialLh.registeredAddress);
  const [email, setEmail] = useState(initialLh.email || (isNamePlaceholder ? userEmail : ""));
  const [phone, setPhone] = useState(initialLh.phone);
  const [website, setWebsite] = useState(initialLh.website);
  const [frn, setFrn] = useState(kind === "practice" ? initialLh.tagline.replace(/^.*FRN\s*/i, "") : "");

  // People
  const [people, setPeople] = useState<PersonRow[]>(() => {
    const fromOrg = initialOrg
      .filter((m) => m.role === "director" || m.isSignatory || m.role === "kmp")
      .map((m) => ({
        key: m.id,
        name: m.fullName,
        designation: m.designation,
        equityPct: null,
        isDirector: m.role.includes("director"),
        din: m.din,
        email: m.email,
        signatory: m.isSignatory,
      }));
    if (fromOrg.length) return fromOrg;
    return [
      { key: rid(), name: userName, designation: kind === "practice" ? "Partner" : "Founder & CEO", equityPct: null, isDirector: true, din: "", email: userEmail, signatory: true },
      ...(kind === "founder"
        ? [{ key: rid(), name: "", designation: "Co-founder", equityPct: null, isDirector: true, din: "", email: "", signatory: false }]
        : []),
    ];
  });

  // Clients (CA/CS)
  const [clientText, setClientText] = useState("");
  const clients = useMemo(() => parseClientLines(clientText), [clientText]);
  const [clientState, setClientState] = useState<Record<string, ClientRow>>({});

  // Generation
  const [phase, setPhase] = useState<"form" | "working" | "done">("form");
  const [progress, setProgress] = useState<Array<{ label: string; state: "todo" | "doing" | "done" | "warn"; note?: string }>>([]);
  const [docs, setDocs] = useState<KitDocument[]>([]);
  const [members, setMembers] = useState<OrgMember[]>(initialOrg);
  const [calendar, setCalendar] = useState<CalendarItem[]>([]);
  const [startupSlug, setStartupSlug] = useState<string | null>(null);
  const [addedClients, setAddedClients] = useState<Array<{ name: string; slug: string; opsCompanyId: string }>>([]);
  const [preview, setPreview] = useState<KitDocument | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const sealRef = useRef<HTMLDivElement | null>(null);

  const identity = useMemo(() => mergeIdentities(decodeIdentity(idNumber), decodeIdentity(gstin), decodeIdentity(pan)), [idNumber, gstin, pan]);
  const derivedPan = pan || (gstin ? panFromGstin(gstin) ?? "" : "");

  useEffect(() => {
    if (gstin && !pan) {
      const p = panFromGstin(gstin);
      if (p && checkGstin(gstin).status !== "error") setPan(p);
    }
  }, [gstin, pan]);

  /* -------------------------------------------------------------- logo */
  const onLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoBusy(true);
    try {
      const dataUrl = await prepareLogo(file);
      const analysis = await extractLogoColors(dataUrl);
      setSuggestions(analysis.suggestions);
      const first = analysis.suggestions[0];
      setPaletteId(first?.id ?? null);
      setLh((cur) => ({
        ...cur,
        logoDataUrl: dataUrl,
        design: first ? { ...cur.design, palette: first.palette, paletteSource: "logo" } : cur.design,
        accentColor: first?.palette.primary ?? cur.accentColor,
      }));
      toast.success(analysis.monochrome ? "Logo added. It's black and white, so we picked a calm neutral palette." : "Logo added. Brand colours picked from it.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read that logo.");
    } finally {
      setLogoBusy(false);
    }
  };

  const choosePalette = (s: PaletteSuggestion) => {
    setPaletteId(s.id);
    setLh((cur) => ({ ...cur, design: { ...cur.design, palette: s.palette, paletteSource: "logo" }, accentColor: s.palette.primary }));
  };

  /* ---------------------------------------------------------- validation */
  const companyErrors = useMemo(() => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = kind === "practice" ? "Enter your firm's name." : "Enter the company's legal name.";
    if (kind === "founder" && india) {
      if (idNumber && !identity.cin && !identity.llpin) e.id = decodeIdentity(idNumber).note || "That doesn't look like a CIN or LLPIN.";
      const hint = nameSuffixHint(name, identity.companyType);
      if (hint) e.nameHint = hint;
    }
    if (gstin && checkGstin(gstin).status === "error") e.gstin = (checkGstin(gstin) as { note: string }).note;
    if (pan && checkPan(pan).status === "error") e.pan = (checkPan(pan) as { note: string }).note;
    if (gstin && pan && !gstinMatchesPan(gstin, pan)) e.pan = "This GSTIN belongs to a different PAN.";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "That email doesn't look right.";
    if (address.trim() && address.trim().length < 10) e.address = "Add the full address with the PIN code.";
    if (india && address.trim() && !/\b\d{6}\b/.test(address)) e.addressHint = "Add the 6-digit PIN code so documents and the seal show the right city.";
    return e;
  }, [name, kind, india, idNumber, identity, gstin, pan, email, address]);
  const companyBlocking = ["name", "id", "gstin", "pan", "email", "address"].some((k) => companyErrors[k]);

  const peopleErrors = useMemo(() => {
    const named = people.filter((p) => p.name.trim());
    if (named.length === 0) return "Add at least one person who signs for the company.";
    const total = named.reduce((a, p) => a + (Number(p.equityPct) || 0), 0);
    if (total > 100.0001) return `Shareholding adds up to ${total}%. It can't be more than 100%.`;
    const badDin = named.find((p) => p.din && !/^\d{8}$/.test(p.din));
    if (badDin) return `${badDin.name}'s DIN should be 8 digits.`;
    const badMail = named.find((p) => p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email));
    if (badMail) return `${badMail.name}'s email doesn't look right.`;
    if (kind === "founder" && !named.some((p) => p.isDirector)) return "A company needs at least one director.";
    return null;
  }, [people, kind]);

  /* ------------------------------------------------------------ generate */
  const setP = (i: number, state: "doing" | "done" | "warn", note?: string) =>
    setProgress((cur) => cur.map((p, idx) => (idx === i ? { ...p, state, note } : p)));

  const generate = async () => {
    const named = people.filter((p) => p.name.trim());
    const signer = named.find((p) => p.signatory) ?? named[0]!;
    const steps =
      kind === "founder"
        ? ["Letterhead, seal and signature block", "Directors and signatories", "Company record and compliance calendar", "Board resolutions, agreements and policies", "Saving everything to your vault"]
        : ["Firm letterhead, seal and signature block", "Partners and signatories", `Adding ${clients.filter((c) => c.status === "ready").length} clients with their calendars`, "Engagement letters and firm policies", "Saving everything to your vault"];
    setProgress(steps.map((label) => ({ label, state: "todo" })));
    setPhase("working");
    try {
      // 1. Letterhead
      setP(0, "doing");
      const isLlp = identity.entityType === "llp" && kind === "founder";
      const design = {
        ...lh.design,
        entityType: isLlp ? ("llp" as const) : ("company" as const),
        llpin: identity.llpin ?? lh.design.llpin,
        pan: derivedPan.toUpperCase(),
        showIds: { ...lh.design.showIds, pan: Boolean(derivedPan) },
        showSeal: true,
        sealStyle: lh.design.sealStyle || "round",
        signatories: [{ id: "sig1", name: signer.name.trim(), title: signer.designation.trim() || "Director", signatureDataUrl: null, scale: 100 }],
        defaultSignatoryId: "sig1",
      };
      const tagline =
        kind === "practice"
          ? ["Chartered Accountants / Company Secretaries", frn.trim() ? `FRN ${frn.trim()}` : ""].filter(Boolean).join(" · ")
          : identity.companyType ?? lh.tagline;
      const saved = await api<{ letterhead: CompanyLetterhead }>("/api/ops/letterhead", {
        method: "POST",
        body: JSON.stringify({
          companyId: lh.id,
          companyName: name.trim(),
          tagline,
          cin: kind === "founder" ? identity.cin ?? "" : "",
          gstin: gstin.trim().toUpperCase(),
          registeredAddress: address.trim(),
          email: email.trim(),
          phone: phone.trim(),
          website: website.trim(),
          logoDataUrl: lh.logoDataUrl ?? null,
          accentColor: lh.design.palette.primary,
          templateStyle: lh.templateStyle,
          watermarkEnabled: false,
          watermarkText: "",
          signatoryName: signer.name.trim(),
          signatoryTitle: signer.designation.trim() || "Director",
          footerNote: kind === "founder" && !isLlp ? "Registered under the Companies Act, 2013" : "",
          design,
        }),
      });
      const fresh = saved.letterhead;
      setLh(fresh);
      setP(0, "done");

      // 2. People
      setP(1, "doing");
      const existing = await api<{ members: OrgMember[] }>(`/api/ops/org?company=${encodeURIComponent(fresh.id)}`).then((r) => r.members).catch(() => [] as OrgMember[]);
      const all = [...existing];
      for (const [i, p] of named.entries()) {
        if (all.some((m) => m.fullName.trim().toLowerCase() === p.name.trim().toLowerCase())) continue;
        const r = await api<{ member: OrgMember }>("/api/ops/org", {
          method: "POST",
          body: JSON.stringify({
            companyId: fresh.id,
            fullName: p.name.trim(),
            designation: p.designation.trim(),
            role: kind === "practice" ? "kmp" : p.isDirector ? "director" : "kmp",
            din: p.din.trim(),
            email: p.email.trim(),
            isSignatory: p === signer,
            signingScopes: p === signer ? ["all"] : [],
            signOrder: p === signer ? 1 : 10 + i,
            appointedOn: "",
          }),
        });
        all.push(r.member);
      }
      setMembers(all);
      setP(1, "done");

      // 3. Company record + calendar, or clients
      setP(2, "doing");
      let added: Array<{ name: string; slug: string; opsCompanyId: string; cin: string; email: string }> = [];
      if (kind === "founder") {
        const r = await api<{ startup: { slug: string } | null; deadlines: CalendarItem[] }>("/api/onboarding/company", {
          method: "POST",
          body: JSON.stringify({ companyId: fresh.id, name: name.trim(), cin: identity.cin ?? "", gstin: gstin.trim(), address: address.trim(), founderName: signer.name.trim() }),
        });
        setStartupSlug(r.startup?.slug ?? null);
        setCalendar(r.deadlines);
        setP(2, "done", `${r.deadlines.length} upcoming deadlines added`);
      } else {
        const ready = clients.filter((c) => c.status === "ready");
        let failed = 0;
        for (const c of ready) {
          setClientState((s) => ({ ...s, [c.name]: { ...c, status: "adding" } }));
          try {
            const id = decodeIdentity(c.id);
            const r = await api<{ client: { slug: string; name: string; opsCompanyId: string } }>("/api/onboarding/client", {
              method: "POST",
              body: JSON.stringify({ name: c.name, cin: id.cin ?? "", gstin: id.gstin ?? "", email: c.email }),
            });
            added.push({ ...r.client, cin: id.cin ?? id.gstin ?? "", email: c.email });
            setClientState((s) => ({ ...s, [c.name]: { ...c, status: "added" } }));
          } catch (e) {
            failed++;
            setClientState((s) => ({ ...s, [c.name]: { ...c, status: "error", note: e instanceof Error ? e.message : "Couldn't add" } }));
          }
        }
        setAddedClients(added);
        setP(2, failed ? "warn" : "done", failed ? `${added.length} added, ${failed} need attention` : `${added.length} clients added`);
        const cal = await api<{ deadlines?: Array<{ title: string; authority: string; dueDate: string; status: string }> }>(
          `/api/ops/calendar?company=${encodeURIComponent(fresh.id)}`,
        ).catch(() => ({ deadlines: [] }));
        setCalendar((cal.deadlines ?? []).filter((d) => d.status !== "filed").slice(0, 40));
      }

      // 4. Documents
      setP(3, "doing");
      const input: KitInput = { kind, founders: named };
      const specs = kitFor(input);
      const ctx = buildTemplateContext(fresh, all);
      const templates = new Map<string, TemplateDef>();
      await Promise.all(
        [...new Set([...specs.map((s) => s.templateId), ...(added.length ? ["professional-engagement"] : [])])].map(async (id) => {
          const res = await fetch(`${TEMPLATE_BASE}/${id}.md`);
          if (res.ok) templates.set(id, parseTemplateFile(await res.text()));
        }),
      );
      const rendered = specs.filter((s) => templates.has(s.templateId)).map((s) => renderKitDocument(s, templates.get(s.templateId)!, ctx, input));
      const vaultKey = new Map<KitDocument, string>();
      const engagement = templates.get("professional-engagement");
      if (engagement) {
        for (const c of added.slice(0, 40)) {
          const doc = (
            renderKitDocument(
              {
                templateId: "professional-engagement",
                title: `Engagement letter: ${c.name}`,
                why: "Ready to send to the client for signature.",
                group: "Firm",
                values: (): Record<string, string> => ({ cpName: c.name, cpType: "Company", ...(c.cin ? { cpId: c.cin } : {}) }),
              },
              engagement,
              ctx,
              input,
            )
          );
          // One vault slot per client, so re-running onboarding replaces rather than duplicates it.
          vaultKey.set(doc, `engagement-${c.slug}`.slice(0, 60));
          rendered.push(doc);
        }
      }
      setDocs(rendered);
      setP(3, "done", `${rendered.length} documents`);

      // 5. Save
      setP(4, "doing");
      for (let i = 0; i < rendered.length; i += 16) {
        await api("/api/onboarding/kit", {
          method: "POST",
          body: JSON.stringify({
            companyId: fresh.id,
            docs: rendered.slice(i, i + 16).map((d) => ({
              // Per-client engagement letters each get their own slot in the vault.
              templateId: vaultKey.get(d) ?? d.templateId,
              title: d.title,
              category: d.docCategory,
              text: d.text,
            })),
          }),
        });
      }
      setP(4, "done");
      setPhase("done");
      setStep(3);
      try {
        localStorage.setItem("onboarding:setup-done", "1");
      } catch {
        /* storage blocked */
      }
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong. Your progress is saved; try again.");
      setProgress((cur) => cur.map((p) => (p.state === "doing" ? { ...p, state: "warn", note: e instanceof Error ? e.message : "Failed" } : p)));
    }
  };

  /* ------------------------------------------------------------ download */
  const sealSvg = () => {
    const svg = sealRef.current?.querySelector("svg");
    return svg ? svgMarkup(svg as SVGSVGElement) : null;
  };
  const signer = people.find((p) => p.signatory && p.name.trim()) ?? people.find((p) => p.name.trim());
  const signatureBlockText = [`For ${lh.companyName}`, "", "", "______________________________", signer?.name ?? "", signer?.designation ?? "Director", ""].join("\n");
  const orgChartText = useMemo(
    () => [`${lh.companyName}: people and signing authority`, "", ...members.map((m) => `• ${m.fullName}, ${m.designation || m.role}${m.din ? ` (DIN ${m.din})` : ""}${m.isSignatory ? " · authorised signatory" : ""}`)].join("\n"),
    [lh.companyName, members],
  );

  const downloadZip = async () => {
    setZipBusy("Preparing…");
    try {
      const { buildKitZip } = await import("@/lib/onboarding/kit-export");
      const blob = await buildKitZip(lh, docs, { sealSvg: sealSvg(), calendar, orgChartText, signatureBlockText }, (d, t) => setZipBusy(`${d} of ${t}…`));
      await logGeneratedDocument({ kind: "company_kit", title: `${lh.companyName} company kit`, format: "zip", content: blob });
      downloadBlob(blob, `${lh.companyName.replace(/[^\w]+/g, "-")}-company-kit.zip`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't build the download.");
    } finally {
      setZipBusy(null);
    }
  };
  const downloadPdf = async () => {
    setZipBusy("Making PDF…");
    try {
      const { buildKitPdf } = await import("@/lib/onboarding/kit-export");
      const pdf = await buildKitPdf(lh, docs);
      await logGeneratedDocument({ kind: "company_kit", title: `${lh.companyName} company kit`, format: "pdf", content: pdf });
      downloadBlob(pdf, `${lh.companyName.replace(/[^\w]+/g, "-")}-company-kit.pdf`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't build the PDF.");
    } finally {
      setZipBusy(null);
    }
  };
  const downloadOne = async (d: KitDocument) => {
    try {
      const { buildKitDocx } = await import("@/lib/onboarding/kit-export");
      const file = await buildKitDocx(lh, d);
      await logGeneratedDocument({ kind: "company_kit", title: `${d.title} (${lh.companyName})`, format: "docx", content: file });
      downloadBlob(file, `${d.title.replace(/[^\w]+/g, "-")}.docx`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't build the Word file.");
    }
  };

  /* ---------------------------------------------------------------- view */
  const steps = STEPS[kind];
  const canNext = step === 0 ? true : step === 1 ? !companyBlocking : step === 2 ? !peopleErrors && (kind === "founder" || clients.every((c) => c.status !== "error") || clients.length === 0) : false;

  return (
    <div className="page max-w-[1120px] space-y-6 pb-24">
      <header className="space-y-3">
        <p className="eyebrow">{kind === "practice" ? "Set up your firm" : "Set up your company"}</p>
        <h1 className="page-title text-fg text-balance">
          {phase === "done" ? `Your kit for ${lh.companyName} is ready` : kind === "practice" ? "Three steps to your firm's branded kit" : "Three steps to your company's branded kit"}
        </h1>
        <p className="text-sm text-fg-secondary max-w-[64ch]">
          {phase === "done"
            ? "Everything below is filled in with your real details, on your letterhead, and saved to your document vault as drafts."
            : kind === "practice"
              ? "Add your logo and firm details, paste your client list, and we make your letterhead, seal, engagement letters for every client and each client's compliance calendar."
              : "Add your logo, your CIN and your founders. We make your letterhead, seal, signature block, first board resolutions, founders' agreement, offer letter, NDA, policies and compliance calendar."}
        </p>
        <ol className="flex flex-wrap gap-2" aria-label="Setup steps">
          {steps.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                disabled={phase !== "form" || i > step || i === 3}
                onClick={() => setStep(i)}
                className={cn(
                  "chip inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                  i === step ? "border-fg/40 bg-surface text-fg" : i < step || phase === "done" ? "border-line text-fg-secondary" : "border-line text-fg-faint",
                )}
                aria-current={i === step ? "step" : undefined}
              >
                {i < step || phase === "done" ? <Check className="h-3 w-3" /> : <span className="tabular-nums">{i + 1}</span>}
                {label}
              </button>
            </li>
          ))}
        </ol>
      </header>

      {phase === "working" && <Working progress={progress} clients={kind === "practice" ? Object.values(clientState) : []} />}

      {phase === "form" && step === 0 && (
        <Section title={kind === "practice" ? "Your firm's logo" : "Your logo"} hint="We read your brand colours from it and use them on every document. You can skip this and add it later.">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5 items-start">
            <label className="surface-card flex min-h-[200px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line-strong p-6 text-center hover:border-fg/40">
              {lh.logoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={lh.logoDataUrl} alt="Your logo" className="max-h-28 max-w-full object-contain" />
              ) : (
                <ImagePlus className="h-8 w-8 text-fg-muted" />
              )}
              <span className="text-sm font-medium text-fg">{logoBusy ? "Reading colours…" : lh.logoDataUrl ? "Change logo" : "Upload logo"}</span>
              <span className="text-xs text-fg-muted">PNG, JPG, WebP or SVG. Big files are resized for you.</span>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => void onLogo(e.target.files?.[0])} />
            </label>
            <div className="space-y-3 min-w-0">
              <p className="text-xs font-medium text-fg-secondary">{suggestions.length ? "Pick the colours you like" : "Brand colours"}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(suggestions.length ? suggestions : [{ id: "current", name: "Current", hint: "From your saved letterhead", palette: lh.design.palette }]).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => choosePalette(s)}
                    className={cn(
                      "surface-card flex items-center gap-3 rounded-xl border p-3 text-left min-w-0",
                      (paletteId ?? "current") === s.id ? "border-fg/50 ring-3 ring-fg/[0.06]" : "border-line",
                    )}
                  >
                    <span className="flex shrink-0 overflow-hidden rounded-md border border-line">
                      {[s.palette.primary, s.palette.secondary, s.palette.ink, s.palette.tint].map((c) => (
                        <span key={c} className="h-8 w-4" style={{ background: c }} />
                      ))}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-fg">{s.name}</span>
                      <span className="block truncate text-xs text-fg-muted">{s.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>
      )}

      {phase === "form" && step === 1 && (
        <Section
          title={kind === "practice" ? "Your firm" : "Your company"}
          hint={
            kind === "practice"
              ? "This goes on your firm letterhead and every engagement letter."
              : !india
                ? "This goes on your letterhead and every document we prepare."
                : "Paste your CIN and we read the state, year, company type and industry from it. GSTIN fills in your PAN."
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {kind === "founder" && india && (
              <Labeled label="CIN or LLPIN" error={companyErrors.id} className="md:col-span-2">
                <input className={FIELD} value={idNumber} onChange={(e) => setIdNumber(e.target.value.toUpperCase())} placeholder="U62013KA2025PTC198421" autoComplete="off" spellCheck={false} inputMode="text" />
                {identity.source && (identity.cin || identity.llpin) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[identity.companyType, identity.state, identity.incorporationYear ? `Incorporated ${identity.incorporationYear}` : "", identity.industry, identity.listed ? "Listed" : ""]
                      .filter(Boolean)
                      .map((t) => (
                        <span key={t} className="chip inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs text-fg-secondary">
                          <Check className="h-3 w-3 shrink-0 text-pos" /> <span className="truncate">{t}</span>
                        </span>
                      ))}
                  </div>
                )}
                {!idNumber && <p className="mt-1 text-xs text-fg-muted">Not incorporated yet? Leave it blank and add it later in Letterhead.</p>}
              </Labeled>
            )}
            <Labeled label={kind === "practice" ? "Firm name" : "Legal name (as on the certificate of incorporation)"} error={companyErrors.name} warn={companyErrors.nameHint} className="md:col-span-2">
              <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "practice" ? "Sharma & Associates" : "Acme Technologies Private Limited"} />
            </Labeled>
            {kind === "practice" && india && (
              <Labeled label="Firm registration number (ICAI FRN or ICSI unique code)" hint="Optional. Printed under your firm's name.">
                <input className={FIELD} value={frn} onChange={(e) => setFrn(e.target.value.toUpperCase())} placeholder="012345S" />
              </Labeled>
            )}
            {india && (
            <>
            <Labeled label="GSTIN" error={companyErrors.gstin} hint={gstin && checkGstin(gstin).status === "ok" ? (checkGstin(gstin) as { note?: string }).note : "Optional"} warn={checkGstin(gstin).status === "warn" ? (checkGstin(gstin) as { note: string }).note : undefined}>
              <input className={FIELD} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase().trim())} placeholder="29AAKCT1234F1Z5" spellCheck={false} />
            </Labeled>
            <Labeled label="PAN" error={companyErrors.pan} hint={pan && checkPan(pan).status === "ok" ? `${(checkPan(pan) as { note?: string }).note ?? "Valid"}${gstin ? " · from your GSTIN" : ""}` : "Read from your GSTIN when you add it"}>
              <input className={FIELD} value={pan} onChange={(e) => setPan(e.target.value.toUpperCase().trim())} placeholder="AAKCT1234F" spellCheck={false} />
            </Labeled>
            </>
            )}
            <Labeled label="Registered office address" error={companyErrors.address} warn={companyErrors.addressHint} className="md:col-span-2">
              <textarea
                className={cn(FIELD, "h-auto min-h-[76px] py-2")}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={india ? `12, 4th Cross, Indiranagar, Bengaluru, ${identity.state ?? "Karnataka"} 560038` : "Street, city, region and postal code"}
              />
            </Labeled>
            <Labeled label="Email for official letters" error={companyErrors.email}>
              <input className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={india ? "legal@yourcompany.in" : "legal@yourcompany.com"} />
            </Labeled>
            <Labeled label="Phone">
              <input className={FIELD} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={india ? "+91 80 4000 1234" : "Phone with country code"} />
            </Labeled>
            <Labeled label="Website" hint="Optional" className="md:col-span-2">
              <input className={FIELD} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder={india ? "yourcompany.in" : "yourcompany.com"} />
            </Labeled>
          </div>
          {india && <p className="text-xs text-fg-muted">
            Section 12(3)(c) of the Companies Act needs your name, registered office, CIN, phone, email and website on every letterhead. We print whatever you fill in here.
          </p>}
        </Section>
      )}

      {phase === "form" && step === 2 && (
        <div className="space-y-6">
          <Section
            title={kind === "practice" ? "Partners who sign" : "Founders and directors"}
            hint={kind === "practice" ? "The first signatory signs your engagement letters." : "Directors go on board resolutions and the bank mandate; shareholding fills in the founders' agreement."}
          >
            <div className="space-y-3">
              {people.map((p, i) => (
                <div key={p.key} className="surface-card rounded-xl border border-line p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-6 gap-3">
                  <Labeled label="Full name" className="sm:col-span-2">
                    <input className={FIELD} value={p.name} onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Priya Sharma" />
                  </Labeled>
                  <Labeled label="Role" className="sm:col-span-2">
                    <input className={FIELD} value={p.designation} onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, designation: e.target.value } : x)))} placeholder="CEO" />
                  </Labeled>
                  {kind === "founder" ? (
                    <Labeled label="Shares %" className="sm:col-span-1">
                      <input
                        className={FIELD}
                        inputMode="decimal"
                        value={p.equityPct ?? ""}
                        onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, equityPct: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d.]/g, "")) } : x)))}
                        placeholder="50"
                      />
                    </Labeled>
                  ) : (
                    <span className="hidden sm:block sm:col-span-1" />
                  )}
                  <div className="sm:col-span-1 flex items-end justify-end">
                    {people.length > 1 && (
                      <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${p.name || "person"}`} onClick={() => setPeople((cur) => cur.filter((_, j) => j !== i))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <Labeled label="DIN" hint="8 digits, optional" className="sm:col-span-2">
                    <input className={FIELD} inputMode="numeric" value={p.din} onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, din: e.target.value.replace(/\D/g, "").slice(0, 8) } : x)))} placeholder="01234567" />
                  </Labeled>
                  <Labeled label="Email" hint="Optional" className="sm:col-span-2">
                    <input className={FIELD} type="email" value={p.email} onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} placeholder="priya@company.in" />
                  </Labeled>
                  <div className="sm:col-span-2 flex flex-wrap items-end gap-x-4 gap-y-2 pb-1">
                    {kind === "founder" && (
                      <label className="inline-flex items-center gap-2 text-[13px] text-fg-secondary">
                        <input type="checkbox" checked={p.isDirector} onChange={(e) => setPeople((cur) => cur.map((x, j) => (j === i ? { ...x, isDirector: e.target.checked } : x)))} />
                        Director
                      </label>
                    )}
                    <label className="inline-flex items-center gap-2 text-[13px] text-fg-secondary">
                      <input type="radio" name="signatory" checked={p.signatory} onChange={() => setPeople((cur) => cur.map((x, j) => ({ ...x, signatory: j === i })))} />
                      Signs documents
                    </label>
                  </div>
                </div>
              ))}
              {people.length < 10 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPeople((cur) => [...cur, { key: rid(), name: "", designation: kind === "practice" ? "Partner" : "Co-founder", equityPct: null, isDirector: kind === "founder", din: "", email: "", signatory: false }])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add {kind === "practice" ? "a partner" : "a founder or director"}
                </button>
              )}
              {peopleErrors && <ErrorLine>{peopleErrors}</ErrorLine>}
            </div>
          </Section>

          {kind === "practice" && (
            <Section title="Your clients" hint="Paste from Excel or type one per line: company name, CIN or GSTIN, email. We add each one with its letterhead details and statutory calendar, and write an engagement letter for it.">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <div className="space-y-2 min-w-0">
                  <textarea
                    className={cn(FIELD, "h-auto min-h-[180px] py-2 font-mono text-xs")}
                    value={clientText}
                    onChange={(e) => setClientText(e.target.value)}
                    placeholder={"Kaveri Foods Private Limited, U10790TN2021PTC145678, accounts@kaveri.in\nNimbus Health Private Limited, 27AAHCN4567K1Z3"}
                    spellCheck={false}
                  />
                  <label className="btn btn-secondary btn-sm cursor-pointer">
                    <Upload className="h-3.5 w-3.5" /> Upload CSV
                    <input
                      type="file"
                      accept=".csv,text/csv,text/plain"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setClientText(await f.text());
                      }}
                    />
                  </label>
                  <p className="text-xs text-fg-muted">You can skip this and add clients later.</p>
                </div>
                <ul className="space-y-1.5 min-w-0" aria-live="polite">
                  {clients.length === 0 && <li className="text-xs text-fg-muted">Your clients will show here as you paste them.</li>}
                  {clients.map((c, i) => (
                    <li key={`${c.name}-${i}`} className="surface-card flex items-start gap-2 rounded-lg border border-line px-3 py-2 min-w-0">
                      {c.status === "error" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-late" /> : <Check className="mt-0.5 h-4 w-4 shrink-0 text-pos" />}
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-fg">{c.name}</span>
                        <span className="block break-words text-xs text-fg-muted [overflow-wrap:anywhere]">{[c.id, c.note].filter(Boolean).join(" · ")}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Section>
          )}
        </div>
      )}

      {phase === "done" && (
        <KitReady
          kind={kind}
          lh={lh}
          docs={docs}
          members={members}
          calendar={calendar}
          startupSlug={startupSlug}
          clients={addedClients}
          notAdded={Object.values(clientState).filter((c) => c.status === "error")}
          sealRef={sealRef}
          busy={zipBusy}
          onZip={downloadZip}
          onPdf={downloadPdf}
          onOne={downloadOne}
          onPreview={setPreview}
          signatureBlock={signatureBlockText}
        />
      )}

      {phase === "form" && (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+96px)] lg:bottom-3 z-30">
          <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-3 py-2.5 shadow-lg">
            <button type="button" className="btn btn-ghost btn-sm" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {hasKit && (
                <Link href="/dashboard" className="btn btn-ghost btn-sm">
                  Skip for now
                </Link>
              )}
              {step < 2 ? (
                <button type="button" className="btn btn-primary btn-sm" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
                  {step === 0 && !lh.logoDataUrl ? "Skip logo" : "Next"} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" disabled={!canNext} onClick={() => void generate()}>
                  <Sparkles className="h-3.5 w-3.5" /> Make my {kind === "practice" ? "firm's" : "company"} kit
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label={preview.title} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-2 sm:p-6" onClick={() => setPreview(null)}>
          <div className="w-full max-w-[860px] space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
              <p className="min-w-0 truncate text-sm font-medium text-fg">{preview.title}</p>
              <div className="flex gap-1.5">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadOne(preview)}>
                  <Download className="h-3.5 w-3.5" /> Word
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setPreview(null)}>
                  Close
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl">
              <div className="min-w-[640px]">
                <LetterheadSheet letterhead={lh} documentTitle={preview.title} bodyText={preview.text} renderBody={(sig) => renderDocBody(preview.text, sig)} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ parts */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="surface-card rounded-2xl border border-line p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="section-title text-base font-semibold text-fg">{title}</h2>
        {hint && <p className="mt-1 text-sm text-fg-secondary max-w-[70ch]">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Labeled({ label, hint, error, warn, className, children }: { label: string; hint?: string; error?: string; warn?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("block min-w-0 space-y-1.5", className)}>
      <label className="block text-xs font-medium text-fg-secondary">{label}</label>
      {children}
      {error ? (
        <ErrorLine>{error}</ErrorLine>
      ) : warn ? (
        <p className="flex items-start gap-1.5 text-xs text-due">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{warn}</span>
        </p>
      ) : hint ? (
        <p className="text-xs text-fg-muted break-words">{hint}</p>
      ) : null}
    </div>
  );
}

function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-late" role="alert">
      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function Working({ progress, clients }: { progress: Array<{ label: string; state: string; note?: string }>; clients: ClientRow[] }) {
  return (
    <section className="surface-card rounded-2xl border border-line p-5 sm:p-7 space-y-4" aria-live="polite">
      <h2 className="text-base font-semibold text-fg">Making your kit</h2>
      <ol className="space-y-3">
        {progress.map((p) => (
          <li key={p.label} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
              {p.state === "done" ? <Check className="h-4 w-4 text-pos" /> : p.state === "doing" ? <Loader2 className="h-4 w-4 animate-spin text-fg-muted" /> : p.state === "warn" ? <CircleAlert className="h-4 w-4 text-late" /> : <span className="h-2 w-2 rounded-full bg-line-strong" />}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm", p.state === "todo" ? "text-fg-muted" : "text-fg")}>{p.label}</span>
              {p.note && <span className="block text-xs text-fg-muted break-words">{p.note}</span>}
            </span>
          </li>
        ))}
      </ol>
      {clients.length > 0 && (
        <p className="text-xs text-fg-muted">
          Clients: {clients.filter((c) => c.status === "added").length} added
          {clients.some((c) => c.status === "error") ? `, ${clients.filter((c) => c.status === "error").length} need attention` : ""}
        </p>
      )}
    </section>
  );
}

function KitReady(props: {
  kind: Kind;
  lh: CompanyLetterhead;
  docs: KitDocument[];
  members: OrgMember[];
  calendar: CalendarItem[];
  startupSlug: string | null;
  clients: Array<{ name: string; slug: string; opsCompanyId: string }>;
  notAdded: ClientRow[];
  sealRef: React.RefObject<HTMLDivElement | null>;
  busy: string | null;
  onZip: () => void;
  onPdf: () => void;
  onOne: (d: KitDocument) => void;
  onPreview: (d: KitDocument) => void;
  signatureBlock: string;
}) {
  const { kind, lh, docs, members, calendar, startupSlug, clients, notAdded, sealRef, busy } = props;
  const planLimited = notAdded.some((c) => /plan|upgrade|billing|trial/i.test(c.note));
  const q = `?company=${encodeURIComponent(lh.id)}`;
  const groups = [...new Set(docs.map((d) => d.group))];
  const seal = sealPropsFromDesign(lh.design, lh);
  const toFillCount = docs.filter((d) => d.toFill.length).length;
  return (
    <div className="space-y-6">
      <div className="surface-card flex flex-col gap-3 rounded-2xl border border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg">
            {docs.length} documents, your letterhead, seal and calendar{clients.length ? `, and ${clients.length} ${clients.length === 1 ? "client" : "clients"}` : ""}.
          </p>
          <p className="text-xs text-fg-muted">
            {toFillCount ? `${toFillCount} documents have a few blanks for things only you know, like a new hire's name. ` : ""}Saved to your vault as drafts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={props.onZip} disabled={!!busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {busy ?? "Download all (Word + PDF)"}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={props.onPdf} disabled={!!busy}>
            <FileText className="h-3.5 w-3.5" /> One PDF
          </button>
        </div>
      </div>

      {notAdded.length > 0 && (
        <div className="rounded-2xl border border-due/40 bg-due-soft p-4 space-y-2" role="status">
          <p className="flex items-start gap-2 text-sm font-medium text-fg">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-due" />
            <span className="min-w-0">
              {notAdded.length} {notAdded.length === 1 ? "client wasn't" : "clients weren't"} added
              {planLimited ? " because your plan has reached its client limit." : "."}
            </span>
          </p>
          <ul className="space-y-0.5 pl-6 text-xs text-fg-secondary">
            {notAdded.slice(0, 6).map((c) => (
              <li key={c.name} className="break-words">
                {c.name}: {c.note}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pl-6">
            {planLimited && (
              <Link href="/billing" className="btn btn-primary btn-sm">
                See plans
              </Link>
            )}
            <Link href="/import" className="btn btn-secondary btn-sm">
              Add them later
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl border border-line p-4 space-y-3 lg:col-span-2 min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Building2 className="h-4 w-4" /> Letterhead
          </h2>
          <div className="overflow-hidden rounded-xl border border-line">
            <div className="pointer-events-none origin-top-left scale-[0.5] sm:scale-[0.62] w-[200%] sm:w-[161%] h-[300px] sm:h-[340px]">
              <LetterheadSheet letterhead={lh} bodyText="" blank />
            </div>
          </div>
          <Link href={`/letterhead${q}`} className="btn btn-ghost btn-sm">
            Fine-tune layout and fonts <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="surface-card rounded-2xl border border-line p-4 space-y-3 min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Stamp className="h-4 w-4" /> Seal and signature block
          </h2>
          <div ref={sealRef} className="flex justify-center">
            <CompanySeal {...seal} style={lh.design.sealStyle} size={150} />
          </div>
          <pre className="whitespace-pre-wrap break-words rounded-lg bg-surface-subtle p-3 text-xs text-fg-secondary">{props.signatureBlock.trim()}</pre>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
          <FileText className="h-4 w-4" /> Documents
        </h2>
        {groups.map((g) => (
          <div key={g} className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-fg-muted">{g}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {docs
                .filter((d) => d.group === g)
                .map((d) => (
                  <li key={d.title} className="surface-card flex flex-col gap-2 rounded-xl border border-line p-3 min-w-0">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-fg break-words">{d.title}</p>
                      <p className="text-xs text-fg-muted break-words">{d.why}</p>
                    </div>
                    {d.toFill.length > 0 && (
                      <p className="text-xs text-due break-words">To fill: {d.toFill.slice(0, 3).join(", ")}{d.toFill.length > 3 ? ` +${d.toFill.length - 3}` : ""}</p>
                    )}
                    <div className="mt-auto flex flex-wrap gap-1.5">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => props.onPreview(d)}>
                        Preview
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => props.onOne(d)}>
                        <Download className="h-3.5 w-3.5" /> Word
                      </button>
                    </div>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card rounded-2xl border border-line p-4 space-y-3 min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <CalendarDays className="h-4 w-4" /> Compliance calendar
          </h2>
          {calendar.length === 0 ? (
            <p className="text-xs text-fg-muted">No dates yet. They appear once your CIN or GSTIN is saved.</p>
          ) : (
            <ul className="divide-y divide-line">
              {calendar.slice(0, 6).map((c) => (
                <li key={`${c.title}-${c.dueDate}`} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0 text-[13px] text-fg break-words">{c.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-muted">{new Date(`${c.dueDate}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/calendar${q}`} className="btn btn-ghost btn-sm">
            Open calendar ({calendar.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="surface-card rounded-2xl border border-line p-4 space-y-3 min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Network className="h-4 w-4" /> {kind === "practice" ? "Partners" : "Org chart"}
          </h2>
          <ul className="space-y-1.5">
            {members.slice(0, 8).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 text-[13px] min-w-0">
                <span className="min-w-0 truncate text-fg">{m.fullName}</span>
                <span className="shrink-0 truncate text-xs text-fg-muted max-w-[50%]">{m.designation || m.role}{m.isSignatory ? " · signs" : ""}</span>
              </li>
            ))}
          </ul>
          <Link href={`/org${q}`} className="btn btn-ghost btn-sm">
            Open org chart <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {clients.length > 0 && (
        <section className="surface-card rounded-2xl border border-line p-4 space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Users className="h-4 w-4" /> Clients added
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {clients.map((c) => (
              <li key={c.slug} className="min-w-0">
                <Link href={`/startups/${c.slug}`} className="block truncate rounded-lg border border-line px-3 py-2 text-[13px] text-fg hover:bg-surface-subtle">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="surface-card rounded-2xl border border-line p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-fg">What next</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Link href="/settings/team" className="btn btn-secondary btn-sm justify-start">
            <Users className="h-3.5 w-3.5" /> Invite your team
          </Link>
          <Link href={`/studio${q}`} className="btn btn-secondary btn-sm justify-start">
            <FileText className="h-3.5 w-3.5" /> Open the vault
          </Link>
          <Link href={startupSlug ? `/startups/${startupSlug}` : "/dashboard"} className="btn btn-primary btn-sm justify-start">
            Go to {kind === "practice" ? "your clients" : "your company"} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <p className="text-xs text-fg-muted">
          These are starting drafts. Have a CA, CS or lawyer review anything you sign, especially the founders&apos; agreement and ESOP papers.
        </p>
      </section>
    </div>
  );
}
