"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useEscapeToClose } from "@/components/ui/primitives";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import type { CompanyJurisdiction, CompanyLetterhead } from "@/lib/ops/store";

interface CompanySwitcherProps {
  companies: CompanyLetterhead[];
  activeCompany: CompanyLetterhead;
}

export function CompanySwitcher({ companies, activeCompany }: CompanySwitcherProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [modalOpen, setModalOpen] = useState(false);
  useEscapeToClose(modalOpen, () => setModalOpen(false));
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEscapeToClose(menuOpen, () => setMenuOpen(false));
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);
  const [submitting, setSubmitting] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [domain, setDomain] = useState("");
  const [jurisdiction, setJurisdiction] = useState<CompanyJurisdiction>("IN");
  const [cin, setCin] = useState("");
  const [gstin, setGstin] = useState("");

  const switchCompany = (companyId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("company", companyId);
    router.push(`${pathname}?${params.toString()}`);
  };

  const handleCreateCompany = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, domain, jurisdiction, cin, gstin }),
      });
      const data = (await res.json()) as { company?: CompanyLetterhead; error?: string };
      if (!res.ok || !data.company) throw new Error(data.error || "Could not add company.");
      setModalOpen(false);
      setCompanyName("");
      setDomain("");
      setCin("");
      setGstin("");
      toast.success(`Added ${data.company.companyName} (${data.company.jurisdiction}).`);
      switchCompany(data.company.id);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create company.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Compact entity picker: one quiet chip instead of a full-width toolbar on every screen */}
      <div ref={menuRef} className="no-print relative inline-block">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="inline-flex items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 h-8 text-[13px] text-fg-secondary hover:border-line-strong hover:text-fg cursor-pointer"
        >
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold text-accent">
            {activeCompany.jurisdiction}
          </span>
          <span className="font-medium text-fg truncate max-w-[220px]">{activeCompany.companyName}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-fg-muted transition-transform duration-200 ${menuOpen ? "rotate-180" : ""}`} />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="popover-enter absolute left-0 top-[calc(100%+6px)] z-40 w-72 origin-top-left rounded-xl border border-line bg-surface p-1.5 shadow-[0_16px_40px_-12px_rgba(46,38,24,0.25)]"
          >
            <p className="px-2.5 pt-1.5 pb-1 text-xs text-fg-muted">Switch entity</p>
            {companies.map((co) => {
              const active = co.id === activeCompany.id;
              return (
                <button
                  key={co.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setMenuOpen(false);
                    if (!active) switchCompany(co.id);
                  }}
                  className="w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-surface-subtle cursor-pointer"
                >
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-surface-subtle text-[11px] font-semibold text-fg-secondary">
                    {co.jurisdiction}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-fg truncate">{co.companyName}</span>
                    <span className="block text-xs text-fg-muted truncate">
                      {co.domain || "No domain"} · {co.currency}
                    </span>
                  </span>
                  {active && <Check className="h-4 w-4 text-accent shrink-0" />}
                </button>
              );
            })}
            <div className="my-1 h-px bg-line" />
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setModalOpen(true);
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-fg-secondary hover:bg-surface-subtle hover:text-fg cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add another entity
            </button>
          </div>
        )}
      </div>

      {modalOpen && (
        <div
            className="overlay-enter fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
        >
          <div role="dialog" aria-modal="true" className="dialog-enter surface-card w-full max-w-md rounded-2xl p-6 space-y-5 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-fg">
                Add Legal Entity
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-fg-muted hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Jurisdiction
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJurisdiction("IN")}
                    className={`rounded-md py-2 text-xs font-medium border transition cursor-pointer ${
                      jurisdiction === "IN"
                        ? "border-[#09090b] bg-[#09090b] text-white dark:bg-white dark:text-[#09090b]"
                        : "border-[#e4e4e7] text-[#52525b]"
                    }`}
                  >
                    IN · India Pvt Ltd (INR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setJurisdiction("US")}
                    className={`rounded-md py-2 text-xs font-medium border transition cursor-pointer ${
                      jurisdiction === "US"
                        ? "border-[#09090b] bg-[#09090b] text-white dark:bg-white dark:text-[#09090b]"
                        : "border-[#e4e4e7] text-[#52525b]"
                    }`}
                  >
                    US · Delaware C-Corp (USD)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Registered Legal Name
                </label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={jurisdiction === "US" ? "Acme Robotics, Inc." : "Acme Robotics Private Limited"}
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Domain
                </label>
                <input
                  required
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="acmerobotics.com"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-fg-secondary mb-1">
                    {jurisdiction === "US" ? "Delaware File #" : "CIN"}
                  </label>
                  <input
                    value={cin}
                    onChange={(e) => setCin(e.target.value)}
                    placeholder={jurisdiction === "US" ? "DE-7429183" : "U62013KA2026PTC..."}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-fg-secondary mb-1">
                    {jurisdiction === "US" ? "Federal EIN" : "GSTIN"}
                  </label>
                  <input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder={jurisdiction === "US" ? "88-4192750" : "29AABCM1234F1Z5"}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-line px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#09090b] dark:bg-white text-white dark:text-[#09090b] px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {submitting ? "Adding…" : "Add Entity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
