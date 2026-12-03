"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, CheckCircle2, ChevronDown, FileSignature, Info, PenLine, TrendingUp } from "lucide-react";
import { OrbitMascot, OrbitNote } from "@/components/brand/OrbitMascot";
import { Badge, Button, Card, Field, Input, cn } from "@/components/ui/primitives";
import { fmtInr, fmtInrCompact, fmtNum } from "@/lib/format";
import { exitScenario, type PortalGrant, type VestPoint } from "@/lib/portal/equity";
import type { PortalCompanyView } from "@/lib/portal/store";

// Browser-only: forms and tax tables stay out of the server (Worker) bundle.
const HolderActions = dynamic(() => import("./holder-actions"), { ssr: false, loading: () => <div className="skeleton h-40 rounded-2xl" /> });

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

const FREQ_LABEL: Record<number, string> = { 1: "monthly", 3: "every quarter", 12: "every year" };
const KIND_LABEL: Record<string, string> = {
  equity: "Equity shares",
  ccps: "Preference shares (CCPS)",
  ccd: "Convertible debentures (CCD)",
  isafe: "iSAFE note",
  phantom: "Phantom units",
  rev_share: "Revenue share",
};
const BASIS_LABEL = {
  fmv_report: "the latest valuation report",
  last_round: "the last round's valuation",
  none: "no valuation yet",
} as const;

interface Props {
  view: PortalCompanyView | null;
  companies: { slug: string; name: string; role: string }[];
  userName: string;
}

export function EquityPortal({ view, companies, userName }: Props) {
  const router = useRouter();
  if (!view) {
    return (
      <div className="page space-y-8">
        <header className="space-y-2 max-w-2xl">
          <p className="eyebrow">My equity</p>
          <h1 className="page-title text-fg">Your grants and shares</h1>
        </header>
        <Card className="p-6">
          <OrbitNote pose="think" title="No equity is linked to your account yet">
            When your company invites you as an employee or shareholder and links you to your name on its cap table, your
            option grants, vesting and shares show up here. Ask your HR or company secretary to send the invite to the email
            you signed in with.
          </OrbitNote>
        </Card>
      </div>
    );
  }

  const { equity, startup } = view;
  const t = equity.totals;
  const pending = equity.grants.filter((g) => view.acceptance[g.id]?.state !== "accepted");
  const firstName = userName.trim().split(/\s+/)[0] || "there";

  return (
    <div className="page space-y-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 max-w-2xl">
          <p className="eyebrow">My equity · {startup.name}</p>
          <h1 className="page-title text-fg">Hi {firstName}, here is what you own</h1>
          <p className="text-[15px] text-fg-secondary">
            Your option grants and shares at {startup.name}, how much has vested, and an estimate of what it is worth today.
          </p>
        </div>
        {companies.length > 1 && (
          <label className="flex items-center gap-2 text-[13px] text-fg-secondary">
            <span>Company</span>
            <span className="relative">
              <select
                className="field appearance-none pr-9 cursor-pointer"
                value={startup.slug}
                onChange={(e) => router.push(`/me?company=${encodeURIComponent(e.target.value)}`)}
              >
                {companies.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted" aria-hidden />
            </span>
          </label>
        )}
      </header>

      {pending.length > 0 && (
        <Card className="p-4 sm:p-5 flex items-start gap-3 border-due/40">
          <FileSignature className="h-5 w-5 shrink-0 text-due mt-0.5" />
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-fg">
              {pending.length === 1 ? "One grant is waiting for you to accept it" : `${pending.length} grants are waiting for you to accept them`}
            </p>
            <p className="text-[13px] text-fg-secondary">
              A grant is only complete once you accept it. Read the terms below and accept online; no printing or scanning.
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Stat label="Options granted" value={fmtNum(t.optionsGranted)}>
          {equity.grants.length} grant{equity.grants.length === 1 ? "" : "s"}
        </Stat>
        <Stat label="Vested so far" value={fmtNum(t.optionsVested)}>
          {t.optionsGranted > 0 ? `${Math.round((t.optionsVested / t.optionsGranted) * 100)}% of your options` : "No options yet"}
        </Stat>
        <Stat label="Vested options worth today" value={fmtInrCompact(t.vestedGainInr)}>
          Before tax, after paying the exercise price
        </Stat>
        <Stat label="Your share of the company" value={`${t.fdPct.toFixed(t.fdPct < 0.1 ? 3 : 2)}%`}>
          Fully diluted, if every option were exercised
        </Stat>
      </div>

      {equity.grants.length > 0 && (
        <section className="space-y-4">
          <h2 className="section-title text-fg">Your option grants</h2>
          {equity.grants.map((g) => (
            <GrantCard key={g.id} grant={g} slug={startup.slug} acceptance={view.acceptance[g.id]} userName={userName} perShare={equity.price.perShareInr} />
          ))}
        </section>
      )}

      {equity.shares.length > 0 && (
        <Card className="p-5 sm:p-6">
          <h2 className="section-title text-fg">Shares and other holdings</h2>
          <ul className="mt-3 divide-y divide-line">
            {equity.shares.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-fg">{KIND_LABEL[s.kind] ?? s.kind}</p>
                  <p className="text-[13px] text-fg-muted">
                    {s.series}
                    {s.investedInr > 0 && <> · invested {fmtInrCompact(s.investedInr)}</>}
                  </p>
                </div>
                <div className="text-right">
                  {s.pendingConversion ? (
                    <p className="text-[13px] text-fg-secondary">Converts to shares in the next priced round</p>
                  ) : (
                    <>
                      <p className="text-[15px] font-medium text-fg tabular-nums">{fmtNum(s.shares)} {s.kind === "phantom" ? "units" : "shares"}</p>
                      <p className="text-[13px] text-fg-muted tabular-nums">about {fmtInrCompact(s.valueInr)}</p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(equity.grants.length > 0 || t.sharesHeld > 0) && (
        <WorthCalculator view={view} />
      )}

      <HolderActions
        slug={startup.slug}
        companyName={startup.name}
        grants={equity.grants.map((g) => ({ id: g.id, series: g.series, exercisable: g.exercisable, strikeInr: g.strikeInr }))}
        holdings={equity.shares.filter((s) => !s.pendingConversion && s.kind !== "phantom" && s.shares > 0).map((s) => ({ id: s.id, series: s.series, shares: s.shares }))}
        exercises={equity.exercises}
        perShareInr={equity.price.perShareInr}
      />

      <p className="flex items-start gap-2 text-[13px] text-fg-muted max-w-3xl">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Values use {BASIS_LABEL[equity.price.basis]}
          {equity.price.basis !== "none" && <> ({fmtInr(Math.round(equity.price.perShareInr))} a share{equity.price.asOf ? `, dated ${fmtDate(equity.price.asOf)}` : ""})</>}.
          They are estimates, not an offer to buy, and leave out investor preferences and tax. When you exercise, the gain over the
          strike price is taxed as salary (a perquisite) and again as capital gains when you sell. Ask {startup.name}&apos;s HR team for the
          ESOP scheme document.
        </span>
      </p>
    </div>
  );
}

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="p-4 sm:p-5 min-w-0">
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="mt-1 text-2xl sm:text-3xl font-semibold text-fg tabular-nums truncate">{value}</p>
      {children && <p className="mt-1 text-xs text-fg-muted">{children}</p>}
    </Card>
  );
}

function GrantCard({
  grant: g,
  slug,
  acceptance,
  userName,
  perShare,
}: {
  grant: PortalGrant;
  slug: string;
  acceptance: PortalCompanyView["acceptance"][string] | undefined;
  userName: string;
  perShare: number;
}) {
  const router = useRouter();
  const state = acceptance?.state ?? "pending";
  const [open, setOpen] = useState(state !== "accepted");
  const [typed, setTyped] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justAccepted, setJustAccepted] = useState(false);
  const pct = Math.min(100, Math.max(0, g.pctVested));

  const accept = async () => {
    if (!acceptance) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(slug)}/grants/${encodeURIComponent(g.id)}/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ typedName: typed, agree, termsHash: acceptance.termsHash }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(body.error ?? "Could not record your acceptance. Please try again.");
        return;
      }
      setJustAccepted(true);
      toast.success("Accepted. Your company can see it straight away.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[17px] font-semibold text-fg">{fmtNum(g.granted)} options · {g.series}</p>
          <p className="text-[13px] text-fg-muted">
            Granted {fmtDate(g.grantDate)} · exercise price {fmtInr(g.strikeInr)} a share
          </p>
        </div>
        {state === "accepted" ? (
          <Badge tone="emerald">
            <CheckCircle2 className="h-3.5 w-3.5" /> Accepted {fmtDate(acceptance?.acceptedAt ?? null)}
          </Badge>
        ) : state === "terms_changed" ? (
          <Badge tone="amber">Terms changed, accept again</Badge>
        ) : (
          <Badge tone="amber">Waiting for you</Badge>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="text-fg-secondary">
            <span className="font-medium text-fg tabular-nums">{fmtNum(g.vestedAsOf)}</span> vested of {fmtNum(g.granted)}
          </span>
          <span className="text-fg-muted tabular-nums">{pct}%</span>
        </div>
        <div className="h-2.5 rounded-full bg-surface-subtle overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Vested">
          <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-[13px]">
        <Fact label="Next vesting">
          {g.nextVestDate ? (
            <>
              {fmtNum(g.nextVestUnits)} on {fmtDate(g.nextVestDate)}
            </>
          ) : (
            "Fully vested"
          )}
        </Fact>
        <Fact label="Cliff">{g.schedule.cliffMonths > 0 ? `${g.schedule.cliffMonths} months, on ${fmtDate(g.cliffDate)}` : "None"}</Fact>
        <Fact label="Fully vested on">{fmtDate(g.fullyVestedOn)}</Fact>
        <Fact label="Can exercise now">
          {fmtNum(g.exercisable)}
          {g.exercised > 0 && <span className="text-fg-muted"> ({fmtNum(g.exercised)} already exercised)</span>}
        </Fact>
      </div>

      <VestingChart points={g.timeline} granted={g.granted} today={new Date().toISOString().slice(0, 10)} vested={g.vestedAsOf} />

      {perShare > 0 && (
        <p className="flex items-start gap-2 text-[13px] text-fg-secondary">
          <TrendingUp className="h-4 w-4 shrink-0 text-pos mt-0.5" />
          <span>
            Vested options worth about <span className="font-medium text-fg">{fmtInrCompact(g.vestedGainInr)}</span> today; the whole grant about{" "}
            <span className="font-medium text-fg">{fmtInrCompact(g.totalGainInr)}</span>.
          </span>
        </p>
      )}

      <div className="border-t border-line pt-4">
        <button
          type="button"
          className="flex w-full items-center justify-between text-left text-[14px] font-medium text-fg"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <span className="flex items-center gap-2">
            <PenLine className="h-4 w-4 text-fg-muted" />
            {state === "accepted" ? "Terms you accepted" : "Read and accept this grant"}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-fg-muted transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="mt-4 space-y-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
              <Term k="Number of options">{fmtNum(g.granted)}</Term>
              <Term k="Scheme / series">{g.series}</Term>
              <Term k="Exercise price">{fmtInr(g.strikeInr)} per share</Term>
              <Term k="Grant date">{fmtDate(g.grantDate)}</Term>
              <Term k="Vesting">
                Over {g.schedule.totalMonths} months, {FREQ_LABEL[g.schedule.frequencyMonths] ?? "monthly"}, from {fmtDate(g.schedule.startDate)}
              </Term>
              <Term k="Cliff">{g.schedule.cliffMonths} months</Term>
            </dl>
            <p className="text-[13px] text-fg-muted">
              Each vested option lets you buy one equity share at the exercise price, under the company&apos;s ESOP scheme and your grant
              letter. Indian law needs at least one year between grant and first vesting.
            </p>
            {g.warnings.length > 0 && <p className="text-[13px] text-due">{g.warnings.join(" ")}</p>}

            {state === "accepted" ? (
              <div className="flex items-center gap-3 rounded-xl bg-pos-soft px-4 py-3">
                {justAccepted && <OrbitMascot pose="cheer" size={56} />}
                <p className="text-[13px] text-fg-secondary">
                  Accepted by <span className="font-medium text-fg">{acceptance?.typedName}</span> on {fmtDate(acceptance?.acceptedAt ?? null)}. The
                  time, your typed name and these exact terms are kept in the company&apos;s audit trail.
                </p>
              </div>
            ) : (
              <form
                className="space-y-3 rounded-xl border border-line p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void accept();
                }}
              >
                {state === "terms_changed" && (
                  <p className="text-[13px] text-due">The company changed this grant after you accepted it. Please check the new terms and accept again.</p>
                )}
                <label className="flex items-start gap-2.5 text-[13px] text-fg-secondary">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--brand)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  <span>I have read these terms, the grant letter and the ESOP scheme, and I accept this grant.</span>
                </label>
                <Field label="Type your full name to sign" hint={`As on your account: ${userName}`}>
                  <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="name" placeholder={userName} maxLength={160} />
                </Field>
                <Button type="submit" disabled={busy || !agree || typed.trim().length < 2}>
                  <FileSignature className="h-4 w-4" />
                  {busy ? "Recording…" : "Accept grant"}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-subtle px-3 py-2.5 min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-0.5 text-fg">{children}</p>
    </div>
  );
}

function Term({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5 sm:block sm:border-0 sm:py-0">
      <dt className="text-fg-muted">{k}</dt>
      <dd className="text-fg text-right sm:text-left">{children}</dd>
    </div>
  );
}

/**
 * Step chart of cumulative vested options, drawn as plain SVG (no chart library in the Worker bundle).
 * Shapes stretch to the card width; labels are HTML so text keeps its size on every screen.
 */
function VestingChart({ points, granted, today, vested }: { points: VestPoint[]; granted: number; today: string; vested: number }) {
  if (points.length < 2) return null;
  const W = 1000;
  const H = 120;
  const t0 = Date.parse(points[0]!.date);
  const t1 = Date.parse(points[points.length - 1]!.date);
  const span = Math.max(1, t1 - t0);
  const pct = (d: string) => Math.min(100, Math.max(0, ((Date.parse(d) - t0) / span) * 100));
  const x = (d: string) => (pct(d) / 100) * W;
  const y = (v: number) => H - 2 - (v / Math.max(1, granted)) * (H - 6);
  let d = `M 0 ${y(0)}`;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i]!;
    d += ` H ${x(p.date)} V ${y(p.cumulative)}`;
  }
  const area = `${d} V ${H} H 0 Z`;
  const todayPct = pct(today);
  // One label per calendar year (1 Jan), so labels never crowd.
  const firstYear = Number(points[0]!.date.slice(0, 4)) + 1;
  const lastYear = Number(points[points.length - 1]!.date.slice(0, 4));
  const years: number[] = [];
  for (let yr = firstYear; yr <= lastYear; yr += 1) years.push(yr);
  return (
    <figure className="space-y-1.5">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-28 w-full" role="img" aria-label={`Vesting timeline: ${vested} of ${granted} options vested`}>
          <path d={area} fill="var(--brand-soft)" />
          <path d={d} fill="none" stroke="var(--brand)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-fg-muted" style={{ left: `${todayPct}%` }}>
          <span className={cn("absolute top-0 whitespace-nowrap text-[11px] text-fg-muted", todayPct > 85 ? "right-1" : "left-1")}>Today</span>
        </div>
      </div>
      <div className="relative h-4 text-[11px] text-fg-muted">
        {years.map((yr) => {
          const left = pct(`${yr}-01-01`);
          if (left < 4 || left > 96) return null;
          return (
            <span key={yr} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${left}%` }}>
              {yr}
            </span>
          );
        })}
      </div>
      <figcaption className="flex items-center gap-1.5 text-xs text-fg-muted">
        <CalendarClock className="h-3.5 w-3.5" /> Options vested over time, from {fmtDate(points[0]!.date)} to {fmtDate(points[points.length - 1]!.date)}
      </figcaption>
    </figure>
  );
}

const PRESETS_X = [1, 2, 5, 10];

function WorthCalculator({ view }: { view: PortalCompanyView }) {
  const { equity, totalFdShares } = view;
  const currentVal = equity.price.perShareInr * totalFdShares;
  const baseCr = currentVal > 0 ? currentVal / 1e7 : 100;
  const [valCr, setValCr] = useState(() => Math.max(1, Math.round(baseCr * 2)));
  const [vestedOnly, setVestedOnly] = useState(false);
  const r = useMemo(
    () =>
      exitScenario({
        exitValuationInr: valCr * 1e7,
        totalFdShares,
        options: equity.grants.map((g) => ({ units: vestedOnly ? g.exercisable : g.granted - g.exercised, strikeInr: g.strikeInr })),
        shares: equity.totals.sharesHeld,
      }),
    [valCr, totalFdShares, equity, vestedOnly],
  );
  const max = Math.max(50, Math.round(baseCr * 20));
  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="section-title text-fg">What could my equity be worth?</h2>
        <p className="text-[13px] text-fg-muted">Pick a company valuation at a future sale or IPO and see your share of it.</p>
      </div>
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="exit-val" className="text-[13px] text-fg-secondary">
            Company valued at
          </label>
          <span className="text-xl font-semibold text-fg tabular-nums">{fmtInrCompact(valCr * 1e7)}</span>
        </div>
        <input
          id="exit-val"
          type="range"
          min={1}
          max={max}
          step={1}
          value={Math.min(valCr, max)}
          onChange={(e) => setValCr(Number(e.target.value))}
          className="w-full accent-[var(--brand)]"
        />
        {currentVal > 0 && (
          <div className="flex flex-wrap gap-2">
            {PRESETS_X.map((m) => (
              <button
                key={m}
                type="button"
                className={cn("chip", Math.round(baseCr * m) === valCr ? "bg-accent-soft text-accent border-accent/30" : "bg-surface-subtle text-fg-secondary border-line")}
                onClick={() => setValCr(Math.max(1, Math.round(baseCr * m)))}
              >
                {m === 1 ? "Today" : `${m}× today`}
              </button>
            ))}
          </div>
        )}
      </div>
      {equity.grants.length > 0 && (
        <label className="flex items-center gap-2 text-[13px] text-fg-secondary">
          <input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={vestedOnly} onChange={(e) => setVestedOnly(e.target.checked)} />
          Only count options vested today
        </label>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Fact label="Value of one share">{fmtInr(Math.round(r.perShareInr))}</Fact>
        {equity.grants.length > 0 && <Fact label="Your options, after exercise price">{fmtInrCompact(r.optionsValueInr)}</Fact>}
        {equity.totals.sharesHeld > 0 && <Fact label="Your shares">{fmtInrCompact(r.sharesValueInr)}</Fact>}
        {equity.grants.length > 0 && r.exerciseCostInr > 0 && <Fact label="Cash to exercise">{fmtInrCompact(r.exerciseCostInr)}</Fact>}
      </div>
      <p className="text-xs text-fg-muted">
        A simple share of the valuation across all {fmtNum(totalFdShares)} fully diluted shares. Real payouts depend on investor preferences,
        new rounds and tax.
      </p>
    </Card>
  );
}
