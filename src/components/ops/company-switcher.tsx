"use client";

import { useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Building2, Globe2, Plus, X } from "lucide-react";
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
      toast.success(`Added ${data.company.companyName} (${data.company.jurisdiction}) to your Director portfolio.`);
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
      <div className="no-print surface-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-[#047857]/10 text-[#047857] dark:text-[#10b981] flex items-center justify-center shrink-0">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6f7a74]">
              Director Multi-Entity Switcher ({companies.length} Companies)
            </p>
            <p className="text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] truncate">
              Managing <span className="font-semibold">{activeCompany.companyName}</span> ·{" "}
              <span className="font-mono text-[#047857] dark:text-[#10b981]">{activeCompany.domain || activeCompany.id}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {companies.map((co) => {
            const active = co.id === activeCompany.id;
            return (
              <button
                key={co.id}
                type="button"
                onClick={() => switchCompany(co.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium border transition cursor-pointer ${
                  active
                    ? "bg-[#0f1b16] text-white border-[#0f1b16] dark:bg-white dark:text-[#0f1b16] dark:border-white shadow-2xs"
                    : "bg-white dark:bg-[#18181b] text-[#47524d] dark:text-[#a1a1aa] border-black/[0.08] dark:border-white/[0.1] hover:border-[#047857]"
                }`}
              >
                <span className="text-[11px]">{co.jurisdiction === "US" ? "🇺🇸" : "🇮🇳"}</span>
                <span>{co.domain || co.companyName}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    active ? "bg-white/15 dark:bg-black/15" : "bg-black/[0.05] dark:bg-white/[0.08]"
                  }`}
                >
                  {co.currency}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-dashed border-black/[0.2] dark:border-white/[0.2] px-2.5 py-1.5 text-xs font-medium text-[#47524d] dark:text-[#a1a1aa] hover:border-[#047857] hover:text-[#047857] transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Entity</span>
          </button>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-md rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-[#047857]" />
                <h3 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                  Add Company to Director Portfolio
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#6f7a74] hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Jurisdiction &amp; Compliance Regime
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJurisdiction("IN")}
                    className={`rounded-xl py-2.5 text-xs font-semibold border transition cursor-pointer ${
                      jurisdiction === "IN"
                        ? "border-[#047857] bg-[#047857]/10 text-[#047857]"
                        : "border-black/[0.08] text-[#6f7a74]"
                    }`}
                  >
                    🇮🇳 India (Pvt Ltd · INR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setJurisdiction("US")}
                    className={`rounded-xl py-2.5 text-xs font-semibold border transition cursor-pointer ${
                      jurisdiction === "US"
                        ? "border-[#1e3a8a] bg-[#1e3a8a]/10 text-[#1e3a8a] dark:text-sky-300"
                        : "border-black/[0.08] text-[#6f7a74]"
                    }`}
                  >
                    🇺🇸 USA (DE C-Corp · USD)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Registered Legal Name
                </label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={jurisdiction === "US" ? "Acme Robotics, Inc." : "Acme Robotics Private Limited"}
                  className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                  Company Domain
                </label>
                <input
                  required
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="acmerobotics.com"
                  className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    {jurisdiction === "US" ? "Delaware File #" : "CIN"}
                  </label>
                  <input
                    value={cin}
                    onChange={(e) => setCin(e.target.value)}
                    placeholder={jurisdiction === "US" ? "DE-7429183" : "U62013KA2026PTC..."}
                    className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    {jurisdiction === "US" ? "Federal EIN" : "GSTIN"}
                  </label>
                  <input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder={jurisdiction === "US" ? "88-4192750" : "29AABCM1234F1Z5"}
                    className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#047857] hover:bg-[#065f46] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {submitting ? "Creating…" : "Add Entity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
