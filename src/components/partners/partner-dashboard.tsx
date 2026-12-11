"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, Field, Select } from "@/components/ui/primitives";
import { call, Panel, SecretBox } from "@/components/security/shared";
import { fmtDay, fmtInr } from "@/lib/format";
import { pct, PARTNER_TERMS } from "@/lib/partners/terms";
import type { Partner, PartnerSummary } from "@/lib/partners/store";

const noopSubscribe = () => () => {};
const rupees = (paise: number) => fmtInr(paise / 100);

export function PartnerDashboard({ orgs }: { orgs: Array<{ id: string; name: string }> }) {
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? "");
  const [state, setState] = useState<{ partner: Partner | null; summary: PartnerSummary | null } | null>(null);
  const [agree, setAgree] = useState(false);
  const [joining, setJoining] = useState(false);
  const base = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );

  const load = useCallback(async () => {
    const r = await call<{ partner: Partner | null; summary: PartnerSummary | null }>(`/api/partners?org=${encodeURIComponent(orgId)}`);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't load the partner programme.");
    setState({ partner: r.json.partner, summary: r.json.summary });
  }, [orgId]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const join = async () => {
    setJoining(true);
    const r = await call<{ partner: Partner; summary: PartnerSummary }>(`/api/partners`, "POST", { org: orgId, acceptTerms: true });
    setJoining(false);
    if (!r.ok) return toast.error(r.json.error ?? "Couldn't join.");
    setState({ partner: r.json.partner, summary: r.json.summary });
    toast.success("You're a Stakethread partner.");
  };

  const s = state?.summary;
  return (
    <div className="space-y-6">
      {orgs.length > 1 && (
        <div className="max-w-sm">
          <Field label="Firm">
            <Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      {!state ? (
        <p className="text-[13px] text-fg-muted">Loading…</p>
      ) : !state.partner ? (
        <Panel title="Join the partner programme" description="Free for CA, CS, CMA and law firms. No targets, no sales calls to sit through.">
          <ul className="space-y-2 text-[14px] text-fg-secondary">
            <li>
              Earn {pct(PARTNER_TERMS.introRate)} of what each client workspace you refer pays us, before GST, for its first {PARTNER_TERMS.introMonths} months, then{" "}
              {pct(PARTNER_TERMS.ongoingRate)} for as long as it pays.
            </li>
            <li>See every referral and rupee earned here, live. Payouts every month once you are owed {rupees(PARTNER_TERMS.minPayoutPaise)}, after a {PARTNER_TERMS.holdDays}-day refund window.</li>
            <li>The client stays yours: you keep running their compliance in your Stakethread practice workspace.</li>
          </ul>
          <label className="mt-5 flex items-start gap-2.5 text-[13px] text-fg-secondary">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              I agree to the{" "}
              <Link href="/partners#terms" className="text-accent underline underline-offset-2">
                partner terms
              </Link>{" "}
              (version {PARTNER_TERMS.version}) for this firm.
            </span>
          </label>
          <div className="mt-4">
            <Button onClick={join} disabled={!agree || joining}>
              Join as a partner
            </Button>
          </div>
        </Panel>
      ) : (
        <>
          <Panel title="Your referral link" description="Share it with founders and companies. Workspaces created from it within 90 days are linked to your firm.">
            <SecretBox value={`${base}/r/${state.partner.code}`} note={`Or ask them to enter partner code ${state.partner.code} when they sign up.`} />
            {state.partner.status === "paused" && <p className="mt-3 text-[13px] text-due">Your partner account is paused. New sign-ups won&apos;t be linked until it&apos;s active again.</p>}
          </Panel>

          {s && (
            <Panel title="Earnings" description={`Commission is ${pct(PARTNER_TERMS.introRate)} for each client's first ${PARTNER_TERMS.introMonths} months, then ${pct(PARTNER_TERMS.ongoingRate)}. Amounts are before TDS.`}>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ["Payable now", s.payablePaise],
                  ["In refund window", s.pendingPaise],
                  ["Earned to date", s.earnedPaise],
                  ["Paid out", s.paidPaise],
                ].map(([label, v]) => (
                  <div key={label as string}>
                    <dt className="text-[13px] text-fg-muted">{label as string}</dt>
                    <dd className="font-num mt-0.5 text-[20px] font-semibold text-fg">{rupees(v as number)}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}

          {s && (
            <Panel title="Referred workspaces" description="Only the name, plan and your commission are shown. You never see data inside a client's workspace unless they invite you.">
              {s.referrals.length === 0 ? (
                <p className="text-[13px] text-fg-muted">No referrals yet. Share your link with a client who needs a cap table, registers or ROC filings.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-left text-fg-muted">
                        <th className="py-2 pr-3 font-medium">Workspace</th>
                        <th className="py-2 pr-3 font-medium">Joined</th>
                        <th className="py-2 pr-3 font-medium">Plan</th>
                        <th className="py-2 pr-3 font-medium">Rate now</th>
                        <th className="py-2 text-right font-medium">Earned</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.referrals.map((r, i) => (
                        <tr key={`${r.name}-${i}`} className="border-b border-line last:border-0">
                          <td className="py-2.5 pr-3 text-fg">{r.name}</td>
                          <td className="py-2.5 pr-3 text-fg-secondary">{fmtDay(r.referredAt)}</td>
                          <td className={`py-2.5 pr-3 ${r.paying ? "text-pos" : "text-fg-muted"}`}>{r.plan}</td>
                          <td className="font-num py-2.5 pr-3 text-fg-secondary">{pct(r.rateNow)}</td>
                          <td className="font-num py-2.5 text-right text-fg">
                            {rupees(r.earnedPaise)}
                            {r.pendingPaise > 0 && <span className="block text-xs text-fg-muted">+{rupees(r.pendingPaise)} pending</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {s && s.payouts.length > 0 && (
            <Panel title="Payouts">
              <ul className="divide-y divide-line text-[13px]">
                {s.payouts.map((p, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 py-2.5">
                    <span className="text-fg-secondary">
                      {fmtDay(p.paidAt)} · {p.reference || "Bank transfer"}
                    </span>
                    <span className="font-num text-fg">
                      {rupees(p.amountPaise)}
                      {p.tdsPaise > 0 && <span className="text-fg-muted"> + {rupees(p.tdsPaise)} TDS</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-[13px] text-fg-muted">
            To get paid, email your PAN and bank or UPI details from your firm&apos;s address to info@mldynamic.com once. We deduct TDS where the law needs it and
            send a TDS certificate.
          </p>
        </>
      )}
    </div>
  );
}
