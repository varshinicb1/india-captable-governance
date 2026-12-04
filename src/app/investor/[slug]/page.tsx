import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { loadInvestorCompany } from "@/lib/investor/access";
import { requirePageInvestor } from "@/lib/investor/page";
import type { InvestorUpdate } from "@/lib/portal/updates";
import { RequestAccessButton } from "@/components/investor/request-access-button";
import { Card } from "@/components/ui/primitives";
import { fmtInrCompact, fmtNum } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Investment", robots: { index: false } };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const fmtSize = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** One company, as an investor sees it: their own holding and SH-1, the cap table if allowed, MIS reports, updates. */
export default async function InvestorCompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { ctx, link } = await requirePageInvestor(slug, `/investor/${slug}`);
  const v = await loadInvestorCompany(link, ctx.user.id);
  const t = v.holdings?.equity.totals;
  const notes = v.holdings?.equity.shares.filter((s) => s.pendingConversion) ?? [];
  const mis = v.files.filter((f) => f.kind === "mis");
  const docs = v.files.filter((f) => f.kind === "document");
  const cap = v.access.capTable;

  return (
    <div className="page space-y-6">
      <header className="space-y-2 max-w-2xl">
        <Link href="/investor" className="text-[13px] text-fg-muted hover:text-fg hover:underline">
          All your investments
        </Link>
        <h1 className="page-title text-fg">{v.startup.name}</h1>
        <p className="text-[15px] text-fg-secondary">
          {v.holder ? (
            <>
              You hold as <span className="font-medium text-fg">{v.holder}</span> on the register.
            </>
          ) : (
            "The company hasn't linked you to your name on its cap table yet. Ask them to, and your holding shows up here."
          )}
        </p>
      </header>

      {t && (t.sharesHeld > 0 || t.investedInr > 0) && (
        <Card className="p-5 sm:p-6 space-y-4">
          <h2 className="section-title text-fg">Your holding</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Fact label="Shares (as converted)">{fmtNum(t.sharesHeld)}</Fact>
            <Fact label="Ownership, fully diluted">{t.fdPct.toFixed(2)}%</Fact>
            <Fact label="Invested">{fmtInrCompact(t.investedInr)}</Fact>
            <Fact label="Worth today">{fmtInrCompact(t.sharesValueInr + t.vestedGainInr)}</Fact>
          </div>
          {notes.map((s) => (
            <p key={s.id} className="text-[13px] text-fg-secondary">
              {s.series}: {fmtInrCompact(s.investedInr)} converts to shares in the next priced round.
            </p>
          ))}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6 space-y-3">
          <h2 className="section-title text-fg">Your share certificates</h2>
          {v.certificates.length === 0 ? (
            <p className="text-[14px] text-fg-muted">No certificates on the register for your name yet. Debentures and iSAFEs get a certificate when they convert.</p>
          ) : (
            <>
              <p className="text-[14px] text-fg-secondary">
                {v.certificates.length === 1 ? "One certificate" : `${v.certificates.length} certificates`} in Form SH-1, from the company&apos;s
                register of allotments. Only yours are shown.
              </p>
              <Link href={`/investor/${v.startup.slug}/certificates`} className="btn btn-primary">
                View and download
              </Link>
            </>
          )}
        </Card>

        <Card className="p-5 sm:p-6 space-y-3">
          <h2 className="section-title text-fg">Cap table</h2>
          {cap.state === "open" ? (
            <>
              <p className="text-[14px] text-fg-secondary">Every holder by name and holding. The company is told each time you open it.</p>
              <Link href={`/investor/${v.startup.slug}/cap-table`} className="btn btn-primary">
                Open the cap table
              </Link>
            </>
          ) : cap.state === "pending" ? (
            <p className="text-[14px] text-fg-secondary">You asked on {fmtDate(cap.requestedAt)}. You&apos;ll get a notification when the company answers.</p>
          ) : cap.state === "off" ? (
            <p className="text-[14px] text-fg-secondary">
              {v.holder ? "This company doesn't share its cap table with your group of holders." : "Available once the company links you to your holding."}
            </p>
          ) : (
            <>
              <p className="text-[14px] text-fg-secondary">
                {cap.state === "denied" ? "The company declined your last request. You can ask again." : "The company shares its cap table with holders who ask."}
              </p>
              <RequestAccessButton slug={v.startup.slug} />
            </>
          )}
        </Card>
      </div>

      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="section-title text-fg">MIS reports and documents</h2>
        {v.files.length === 0 ? (
          <p className="text-[14px] text-fg-muted">The company hasn&apos;t shared any reports with investors yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {[...mis, ...docs].map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] text-fg">{f.name}</p>
                    <p className="text-[13px] text-fg-muted">
                      {f.kind === "mis" ? "MIS report" : "Document"} · shared {fmtDate(f.sharedAt)} · {fmtSize(f.sizeBytes)}
                    </p>
                  </div>
                </div>
                <a href={`/api/investor/${v.startup.slug}/files/${f.id}`} className="btn btn-ghost btn-sm" download>
                  <Download className="h-4 w-4" aria-hidden />
                  Download
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="section-title text-fg">Company updates</h2>
        {v.updates.length === 0 ? (
          <p className="text-[14px] text-fg-muted">No updates yet.</p>
        ) : (
          <div className="space-y-3">
            {v.updates.map((u, i) => (
              <UpdateView key={u.id} u={u} open={i === 0} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-subtle px-3 py-2.5 min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[15px] font-medium text-fg font-num">{children}</p>
    </div>
  );
}

function UpdateView({ u, open }: { u: InvestorUpdate; open: boolean }) {
  return (
    <details open={open} className="rounded-xl border border-line px-4 py-3">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 truncate text-[14px] font-medium text-fg">{u.title}</span>
        <span className="shrink-0 text-xs text-fg-muted">
          {u.period} · {fmtDate(u.createdAt)}
        </span>
      </summary>
      <div className="mt-3 space-y-3 text-[13px] text-fg-secondary">
        {u.metrics.length > 0 && (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {u.metrics.map((m, i) => (
              <div key={i} className="rounded-lg bg-surface-subtle px-2.5 py-1.5">
                <dt className="text-fg-muted">{m.label}</dt>
                <dd className="font-medium text-fg">{m.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {u.highlights && <p className="whitespace-pre-line">{u.highlights}</p>}
        {u.asks && (
          <p className="whitespace-pre-line">
            <span className="font-medium text-fg">Asks: </span>
            {u.asks}
          </p>
        )}
        <p className="text-xs text-fg-muted">From {u.author}</p>
      </div>
    </details>
  );
}
