import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { CheckCircle2, Clock, RefreshCw, UserPlus } from "lucide-react";
import { getDb, schema } from "@/db";
import { requirePageStartupAccess } from "@/lib/access/server";
import { companyGrantStatus } from "@/lib/portal/store";
import { listUpdates } from "@/lib/portal/updates";
import { RequestInbox, UpdateComposer } from "@/components/portal/portal-admin-lazy";
import { Badge, Card } from "@/components/ui/primitives";
import { OrbitNote } from "@/components/brand/OrbitMascot";
import { fmtInr, fmtNum } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Employee and investor portal — Stakethread",
  description: "Which option grants employees have accepted online, and who still needs an invite.",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** For company admins: grant acceptance status and who is linked to the employee portal. */
export default async function PortalAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requirePageStartupAccess(slug, "captable:write", `/portal/${slug}`);
  const startup = ctx.startup!;
  const db = await getDb();
  const members = await db
    .select({ holderName: schema.companyMemberships.holderName, role: schema.companyMemberships.role })
    .from(schema.companyMemberships)
    .where(eq(schema.companyMemberships.startupId, startup.id));
  const grants = await companyGrantStatus(startup, members.flatMap((m) => (m.holderName ? [m.holderName] : [])));
  const updates = await listUpdates(startup.id);
  const investors = members.filter((m) => m.role === "investor").length;
  const accepted = grants.filter((g) => g.state === "accepted").length;
  const notInvited = grants.filter((g) => !g.hasPortalUser).length;

  return (
    <div className="page space-y-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 max-w-2xl">
          <p className="eyebrow">Employee and investor portal · {startup.name}</p>
          <h1 className="page-title text-fg">Option grants and acceptance</h1>
          <p className="text-[15px] text-fg-secondary">
            Employees see their own grants, vesting and an estimated value at <span className="font-medium text-fg">My equity</span>, and accept
            each grant online. A grant is only complete once it is accepted.
          </p>
        </div>
        <Link href="/settings/team" className="btn btn-secondary shrink-0">
          <UserPlus className="h-4 w-4" />
          Invite an employee
        </Link>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5">
          <p className="text-[13px] text-fg-muted">Grants</p>
          <p className="mt-1 text-3xl font-semibold text-fg tabular-nums">{grants.length}</p>
        </Card>
        <Card className="p-4 sm:p-5">
          <p className="text-[13px] text-fg-muted">Accepted online</p>
          <p className="mt-1 text-3xl font-semibold text-fg tabular-nums">{accepted}</p>
        </Card>
        <Card className="p-4 sm:p-5">
          <p className="text-[13px] text-fg-muted">Holders not yet invited</p>
          <p className="mt-1 text-3xl font-semibold text-fg tabular-nums">{notInvited}</p>
          <p className="mt-1 text-xs text-fg-muted">Invite as Employee with their cap-table name</p>
        </Card>
      </div>

      <Card className="p-5 sm:p-6">
        <h2 className="section-title text-fg">Every option grant</h2>
        {grants.length === 0 ? (
          <OrbitNote pose="think" title="No option grants on the cap table yet">
            Add ESOP grants on the cap table, then invite each employee so they can see and accept them.
          </OrbitNote>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {grants.map((g) => (
              <li key={g.instrumentId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-fg">{g.holder}</p>
                  <p className="text-[13px] text-fg-muted">
                    {fmtNum(g.granted)} options · {g.series} · {fmtInr(g.strikeInr)} strike · granted {fmtDate(g.grantDate)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!g.hasPortalUser && <Badge tone="neutral">Not invited</Badge>}
                  {g.state === "accepted" ? (
                    <Badge tone="emerald">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Accepted {fmtDate(g.acceptedAt)}
                    </Badge>
                  ) : g.state === "terms_changed" ? (
                    <Badge tone="amber">
                      <RefreshCw className="h-3.5 w-3.5" /> Terms changed, needs a new acceptance
                    </Badge>
                  ) : (
                    <Badge tone="amber">
                      <Clock className="h-3.5 w-3.5" /> Waiting
                    </Badge>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <RequestInbox slug={startup.slug} />

      <UpdateComposer slug={startup.slug} investors={investors} updates={updates} />
    </div>
  );
}
