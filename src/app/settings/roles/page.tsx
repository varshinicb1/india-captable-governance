import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Eye, Minus, ShieldCheck, User } from "lucide-react";
import { requirePageOrgSession } from "@/lib/access/server";
import { pickActiveFirmId } from "@/lib/access/accounts";
import { CAPABILITIES, LEVEL_LABEL, roleGuide, type Level } from "@/lib/access/role-guide";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Roles and access" };

const TONE: Record<Level, string> = {
  manage: "text-fg font-semibold",
  edit: "text-fg font-medium",
  view: "text-fg-secondary",
  own: "text-fg-secondary",
  none: "text-fg-faint",
};

function LevelIcon({ level }: { level: Level }) {
  if (level === "manage") return <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  if (level === "edit") return <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  if (level === "view") return <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  if (level === "own") return <User className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  return <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden />;
}

function Cell({ level }: { level: Level }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${TONE[level]}`}>
      <LevelIcon level={level} />
      {LEVEL_LABEL[level]}
    </span>
  );
}

/**
 * Every role and what it can open, computed from the permission matrix the server enforces.
 * Phones get one card per role; wide screens get the full table.
 */
export default async function RolesPage() {
  const ctx = await requirePageOrgSession("/settings/roles");
  const firmId = pickActiveFirmId(ctx.user, ctx.memberships);
  const mine = ctx.memberships.orgs.find((o) => o.firmId === firmId)?.role ?? null;
  const guide = roleGuide();
  const sections = [
    { title: "Across your organisation", hint: "Applies to every company your organisation manages.", rows: guide.filter((g) => g.scope === "organisation") },
    { title: "For one company only", hint: "Invite people to a single company from that company's People tab.", rows: guide.filter((g) => g.scope === "company") },
  ];

  return (
    <div className="page max-w-[1240px] space-y-6">
      <Link href="/settings/team" className="btn btn-ghost btn-sm">
        <ArrowLeft className="h-3.5 w-3.5" /> Team
      </Link>
      <header className="space-y-2">
        <h1 className="page-title text-fg">Roles and access</h1>
        <p className="max-w-[68ch] text-sm text-fg-secondary">
          Give each person the smallest role that lets them do their job. HR never sees the books, Finance never sees salaries, and
          clients only see their own company. Every rule here is checked on our servers, not just hidden in the app.
        </p>
        {mine && <p className="text-xs text-fg-muted">Your role: {guide.find((g) => g.role === mine)?.label ?? mine}</p>}
      </header>

      {sections.map((s) => (
        <section key={s.title} className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-fg">{s.title}</h2>
            <p className="text-xs text-fg-muted">{s.hint}</p>
          </div>

          {/* Phones and tablets: a card per role. */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:hidden">
            {s.rows.map((r) => (
              <article key={r.role} className={`surface-card rounded-2xl border p-4 space-y-3 min-w-0 ${r.role === mine ? "border-fg/40" : "border-line"}`}>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-fg break-words">{r.label}</h3>
                  <p className="text-xs text-fg-muted">{r.audience}</p>
                  <p className="mt-1 text-[13px] text-fg-secondary break-words">{r.description}</p>
                </div>
                <dl className="divide-y divide-line">
                  {CAPABILITIES.map((c) => (
                    <div key={c.key} className="flex items-center justify-between gap-3 py-1.5">
                      <dt className="min-w-0 text-[13px] text-fg-secondary break-words">{c.label}</dt>
                      <dd className="shrink-0">
                        <Cell level={r.levels[c.key] as Level} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>

          {/* Wide screens: the whole table. */}
          <div className="surface-card hidden overflow-x-auto rounded-2xl border border-line xl:block">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="sticky left-0 bg-surface px-4 py-3 font-medium text-fg-secondary">What</th>
                  {s.rows.map((r) => (
                    <th key={r.role} scope="col" className={`px-3 py-3 align-bottom font-semibold ${r.role === mine ? "text-fg underline decoration-2 underline-offset-4" : "text-fg"}`}>
                      <span className="block max-w-[9rem] leading-tight">{r.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CAPABILITIES.map((c) => (
                  <tr key={c.key} className="border-b border-line last:border-0">
                    <th scope="row" className="sticky left-0 bg-surface px-4 py-2.5 font-normal text-fg-secondary">{c.label}</th>
                    {s.rows.map((r) => (
                      <td key={r.role} className="px-3 py-2.5">
                        <Cell level={r.levels[c.key] as Level} />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="sticky left-0 bg-surface px-4 py-3 align-top font-normal text-fg-muted">Who it&apos;s for</th>
                  {s.rows.map((r) => (
                    <td key={r.role} className="px-3 py-3 align-top text-xs text-fg-muted">
                      <span className="block max-w-[9rem]">{r.audience}</span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="surface-card rounded-2xl border border-line p-4 sm:p-5 space-y-2 text-[13px] text-fg-secondary">
        <h2 className="text-sm font-semibold text-fg">Inviting people</h2>
        <p>
          Owners and admins invite people from <Link href="/settings/team" className="underline">Team</Link>. Invitations go by email; until
          email sending is set up, the invite screen shows a link you can copy and send yourself. Nobody can give a role higher than their own, and
          ownership only moves through an ownership transfer.
        </p>
      </section>
    </div>
  );
}
