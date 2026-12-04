"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { CATEGORY_LABELS, INVESTOR_CATEGORIES, MODE_LABELS, ACCESS_MODES, type AccessMode, type InvestorCategory } from "@/lib/investor/categories";
import type { InvestorAdminState } from "@/lib/investor/admin";

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

/** Company admins: who sees the cap table, requests, share links, files shared with investors, and who looked. */
export function InvestorAccessAdmin({ slug, initial }: { slug: string; initial: InvestorAdminState }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(14);
  const [freshUrl, setFreshUrl] = useState<string | null>(null);

  const refresh = async () => {
    const r = await fetch(`/api/investor-access/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (r.ok) setState((await r.json()) as InvestorAdminState);
    router.refresh();
  };

  const act = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/investor-access/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; url?: string };
      if (!r.ok) {
        toast.error(j.error ?? "That didn't work. Try again.");
        return null;
      }
      if (ok) toast.success(ok);
      await refresh();
      return j;
    } finally {
      setBusy(false);
    }
  };

  const pending = state.requests.filter((r) => r.status === "pending");
  const approved = state.requests.filter((r) => r.status === "approved");
  const activeLinks = state.links.filter((l) => !l.revokedAt && new Date(l.expiresAt) > new Date());

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="section-title text-fg">Who sees the cap table</h2>
          <p className="text-[14px] text-fg-secondary">
            Investors always see their own holding, their own share certificates and your updates. Choose, for each group, whether they also see
            the cap table (names and holdings only, never PAN or address).
          </p>
        </div>
        <ul className="divide-y divide-line">
          {INVESTOR_CATEGORIES.map((c: InvestorCategory) => (
            <li key={c} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <label htmlFor={`rule-${c}`} className="text-[15px] text-fg">
                {CATEGORY_LABELS[c]}
              </label>
              <select
                id={`rule-${c}`}
                className="field w-56 max-w-full"
                value={state.rules[c]}
                disabled={busy}
                onChange={(e) => void act({ action: "set_rule", category: c, mode: e.target.value as AccessMode }, "Saved.")}
              >
                {ACCESS_MODES.map((m) => (
                  <option key={m} value={m} disabled={m === "auto" && !state.plan.autoAccess && state.rules[c] !== "auto"}>
                    {MODE_LABELS[m]}
                    {m === "auto" && !state.plan.autoAccess ? " (Growth plan)" : ""}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        {!state.plan.autoAccess && (
          <p className="text-[13px] text-fg-muted">
            Automatic access, where shareholders you add see everything without asking, is on Growth and above.{" "}
            <Link href="/billing" className="underline hover:text-fg">
              See plans
            </Link>
          </p>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="section-title text-fg">Requests</h2>
        {pending.length === 0 ? (
          <p className="text-[14px] text-fg-muted">No one is waiting.</p>
        ) : (
          <ul className="divide-y divide-line">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] text-fg">{r.holder}</p>
                  <p className="text-[13px] text-fg-muted">
                    {r.name} asked {fmtDate(r.requestedAt)}
                    {r.note ? `: "${r.note}"` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void act({ action: "decide", requestId: r.id, decision: "approved" }, `${r.holder} can see the cap table now.`)}>
                    Approve
                  </button>
                  <button type="button" className="text-[13px] text-fg-secondary underline hover:text-fg" disabled={busy} onClick={() => void act({ action: "decide", requestId: r.id, decision: "denied" }, "Declined.")}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {approved.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[14px] font-medium text-fg">Approved</h3>
            <ul className="divide-y divide-line">
              {approved.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <p className="text-[14px] text-fg-secondary">
                    {r.holder} · approved {fmtDate(r.decidedAt)}
                  </p>
                  <button type="button" className="text-[13px] text-fg-secondary underline hover:text-fg" disabled={busy} onClick={() => void act({ action: "decide", requestId: r.id, decision: "revoked" }, "Access withdrawn.")}>
                    Withdraw access
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="section-title text-fg">Investors with a login</h2>
          <p className="text-[14px] text-fg-secondary">
            Invite an investor with their name exactly as on the cap table.
            {state.plan.autoAccess ? " Or add their email to their stakeholder details: they get access the first time they sign in with it." : ""}
          </p>
        </div>
        {state.investors.length === 0 ? (
          <p className="text-[14px] text-fg-muted">No investors have a login yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {state.investors.map((i) => (
              <li key={i.userId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[15px] text-fg">{i.holder || i.name}</p>
                  <p className="text-[13px] text-fg-muted">
                    {i.categories.length ? i.categories.map((c) => CATEGORY_LABELS[c]).join(", ") : "Not linked to a holding"}
                  </p>
                </div>
                <p className="text-[13px] text-fg-secondary">
                  {i.mode === "auto"
                    ? "Sees the cap table"
                    : i.mode === "off"
                      ? "Own holding only"
                      : i.request?.status === "approved"
                        ? "Approved"
                        : i.request?.status === "pending"
                          ? "Asked, waiting for you"
                          : "Can ask"}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Link href="/settings/team" className="text-[13px] text-fg-secondary underline hover:text-fg">
          Invite an investor
        </Link>
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="section-title text-fg">Share link</h2>
          <p className="text-[14px] text-fg-secondary">
            A read-only link to the cap table for anyone, with or without an account. Names and holdings only. You are told each time it is
            opened, and you can switch it off at any time.
          </p>
        </div>
        {state.plan.shareLink ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const j = await act({ action: "create_link", label, days }, "Link ready. Copy it now: it won't be shown again.");
              if (j?.url) {
                setFreshUrl(j.url);
                setLabel("");
              }
            }}
          >
            <label className="space-y-1 min-w-0 flex-1 basis-56">
              <span className="block text-xs font-medium text-fg-secondary">Who it is for</span>
              <input className="field w-full" required maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Series A investors" />
            </label>
            <label className="space-y-1">
              <span className="block text-xs font-medium text-fg-secondary">Works for</span>
              <select className="field w-36" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[7, 14, 30, 90].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy || !label.trim()}>
              Make a link
            </button>
          </form>
        ) : (
          <p className="text-[13px] text-fg-muted">
            Share links come with every paid plan.{" "}
            <Link href="/billing" className="underline hover:text-fg">
              Choose a plan
            </Link>
          </p>
        )}
        {freshUrl && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-subtle px-3 py-2.5">
            <code className="min-w-0 flex-1 break-all text-[13px] text-fg">{freshUrl}</code>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(freshUrl);
                toast.success("Copied.");
              }}
            >
              <Copy className="h-4 w-4" aria-hidden />
              Copy
            </button>
          </div>
        )}
        {activeLinks.length > 0 && (
          <ul className="divide-y divide-line">
            {activeLinks.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[14px] text-fg">{l.label}</p>
                  <p className="text-[13px] text-fg-muted">
                    Opened {l.views} {l.views === 1 ? "time" : "times"}
                    {l.lastViewedAt ? `, last ${fmtDate(l.lastViewedAt)}` : ""} · ends {fmtDate(l.expiresAt)}
                  </p>
                </div>
                <button type="button" className="text-[13px] text-fg-secondary underline hover:text-fg" disabled={busy} onClick={() => void act({ action: "revoke_link", id: l.id }, "Link switched off.")}>
                  Switch off
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="section-title text-fg">MIS reports and documents</h2>
          <p className="text-[14px] text-fg-secondary">
            Pick files from your documents to share with every investor. Marking one as an MIS report also notifies them.
          </p>
        </div>
        {state.files.length === 0 ? (
          <p className="text-[14px] text-fg-muted">No files uploaded yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {state.files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[14px] text-fg">{f.name}</p>
                  <p className="text-[13px] text-fg-muted">{f.categoryLabel}</p>
                </div>
                <select
                  aria-label={`Share ${f.name} with investors`}
                  className="field w-48 max-w-full"
                  value={f.shared ?? "none"}
                  disabled={busy}
                  onChange={(e) => {
                    const v = e.target.value;
                    void act(v === "none" ? { action: "unshare_file", fileId: f.id } : { action: "share_file", fileId: f.id, kind: v }, v === "none" ? "No longer shared." : "Shared with investors.");
                  }}
                >
                  <option value="none">Not shared</option>
                  <option value="mis">MIS report</option>
                  <option value="document">Document</option>
                </select>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/startups/${slug}?tab=dataroom`} className="text-[13px] text-fg-secondary underline hover:text-fg">
          Upload a file
        </Link>
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="section-title text-fg">Who looked</h2>
          <p className="text-[14px] text-fg-secondary">Every view of the cap table and of share certificates, from the audit trail.</p>
        </div>
        {state.views.length === 0 ? (
          <p className="text-[14px] text-fg-muted">No views yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {state.views.map((v, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <p className="min-w-0 text-[14px] text-fg">{v.summary}</p>
                <p className="text-[13px] text-fg-muted">
                  {fmtDate(v.at)}
                  {v.country ? ` · ${v.country}` : ""}
                  {v.vpnOrHosting ? " · VPN or hosting network" : ""}
                  {v.ip ? ` · ${v.ip}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Link href="/audit" className="text-[13px] text-fg-secondary underline hover:text-fg">
          Full audit trail
        </Link>
      </Card>
    </div>
  );
}

export default InvestorAccessAdmin;
