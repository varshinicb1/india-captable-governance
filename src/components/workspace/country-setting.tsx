"use client";

import { useMemo, useState } from "react";
import { Globe2 } from "lucide-react";
import { toast } from "sonner";
import { countryList, countryName } from "@/jurisdictions/countries";
import { packSummary, resolvePackCode } from "@/jurisdictions/registry";

/**
 * Company settings: country of registration. Changing it moves the company to another jurisdiction pack, so the
 * dialog says plainly what changes and asks for a confirmation.
 */
export function CountrySetting({
  slug,
  country,
  onChanged,
}: {
  slug: string;
  country: string;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(country);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const countries = useMemo(() => countryList(), []);
  const next = packSummary(resolvePackCode({ country: pick }));

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/startups/${slug}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country: pick, confirm: true }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok)
        throw new Error(json.error ?? "Couldn't change the country.");
      toast.success(`Country set to ${countryName(pick)}`);
      setOpen(false);
      setSure(false);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Country of registration: ${countryName(country)}. Change`}
      >
        <Globe2 className="h-3.5 w-3.5" />
        {countryName(country)}
      </button>
      {open && (
        <div
          className="glass-solid rounded-2xl p-4 space-y-3 mt-2 w-[min(22rem,calc(100vw-2rem))] absolute left-0 sm:left-auto sm:right-0 top-full z-40"
          role="group"
          aria-label="Country of registration"
        >
          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">
              Country of registration
            </span>
            <select
              className="field w-full"
              value={pick}
              onChange={(e) => (setPick(e.target.value), setSure(false))}
            >
              {countries.map((c) => (
                <option key={c.code} value={c.code} suppressHydrationWarning>
                  {c.name} ({c.currency})
                </option>
              ))}
            </select>
          </label>
          {pick !== country && (
            <>
              <p className="text-[13px] text-fg-secondary">
                Registers, filings, templates and the currency (
                {next.locale.currency}) switch to {next.name}
                {next.tier === "basic"
                  ? ", where Stakethread tracks the cap table and equity plan but not statutory filings yet"
                  : ""}
                . Amounts already recorded are not converted.
              </p>
              <label className="flex items-start gap-2 text-[13px] text-fg-secondary">
                <input
                  type="checkbox"
                  checked={sure}
                  onChange={(e) => setSure(e.target.checked)}
                  className="mt-0.5"
                />
                The company is registered in {next.name}
              </label>
            </>
          )}
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => (setOpen(false), setPick(country), setSure(false))}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={pick === country || !sure || busy}
              onClick={save}
            >
              {busy ? "Saving…" : "Change country"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
