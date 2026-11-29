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
      toast.success(`Added ${data.company.companyName} (${data.company.jurisdiction}) to your portfolio.`);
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
      <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.07] dark:border-white/[0.08]">
        <div className="flex items-center gap-2 text-xs text-[#47524d] dark:text-[#a1a1aa]">
          <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10b981] shrink-0" />
          <span className="font-semibold text-[#0f1b16] dark:text-[#fafafa]">Entity</span>
          <span className="text-[#d4d4d8] dark:text-[#3f3f46]">·</span>
          <span className="truncate max-w-[260px] sm:max-w-none">{activeCompany.companyName}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.05] dark:border-white/[0.07]">
            {companies.map((co) => {
              const active = co.id === activeCompany.id;
              return (
                <button
                  key={co.id}
                  type="button"
                  onClick={() => switchCompany(co.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    active
                      ? "bg-white dark:bg-[#1c1c20] text-[#0f1b16] dark:text-white shadow-2xs"
                      : "text-[#52525b] dark:text-[#a1a1aa] hover:text-[#0f1b16] dark:hover:text-white"
                  }`}
                >
                  <span>{co.jurisdiction === "US" ? "🇺🇸" : "🇮🇳"}</span>
                  <span>{co.domain || co.companyName}</span>
                  <span className="text-[10px] font-mono text-[#6f7a74]">{co.currency}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-2.5 py-1.5 text-[11.5px] font-medium text-[#47524d] dark:text-[#a1a1aa] hover:border-[#047857] hover:text-[#047857] transition cursor-pointer"
          >
            <Plus className="h-3 w-3" />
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
