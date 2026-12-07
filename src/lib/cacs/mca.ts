import { normaliseCin, parseCin, type CinInfo } from "@/lib/firm/cin";
import { fetchMaster, providerChain } from "@/lib/mca/service";
import { parseSandbox } from "@/lib/mca/providers/sandbox";
import type { McaCompany } from "@/lib/mca/types";

/**
 * Company master data by CIN for the drafting screen. A thin wrapper over src/lib/mca (provider chain, per-firm
 * cache, rate limits, fallback); see docs/mca-data.md. Without a provider key nothing is called and the CIN is
 * still decoded locally (state, year, company type), which never invents a name or address.
 */

export type { McaCompany, McaDirector } from "@/lib/mca/types";

export type McaLookup =
  | { connected: true; ok: true; company: McaCompany; decoded: CinInfo | null; source: string; asOf: string; stale: boolean }
  | { connected: true; ok: false; error: string; decoded: CinInfo | null }
  | { connected: false; decoded: CinInfo | null; needs: string };

export function mcaConfigured(): boolean {
  return providerChain().length > 0;
}

/** Kept for callers and tests that read a Sandbox-style answer. */
export const parseMasterData = parseSandbox;

export async function lookupCin(raw: string, ctx?: { firmId: string; userId: string }): Promise<McaLookup> {
  const cin = normaliseCin(raw);
  const decoded = parseCin(cin);
  if (!mcaConfigured() || !ctx) {
    return {
      connected: false,
      decoded,
      needs: "Company details from MCA need the free data.gov.in key (DATA_GOV_IN_API_KEY). Until then, fill the details in by hand.",
    };
  }
  const r = await fetchMaster({ firmId: ctx.firmId, userId: ctx.userId, cin });
  if (r.ok) return { connected: true, ok: true, company: r.snapshot.company, decoded, source: r.snapshot.provider, asOf: r.snapshot.asOf || r.snapshot.fetchedAt.slice(0, 10), stale: Boolean(r.stale) };
  if (r.reason === "not_configured") return { connected: false, decoded, needs: r.message };
  return { connected: true, ok: false, error: r.message, decoded };
}
