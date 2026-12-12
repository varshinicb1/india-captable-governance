import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Check, ShieldCheck, X } from "lucide-react";
import { getPageSession } from "@/lib/access/server";
import { mcpResource } from "@/lib/agent/http";
import { AGENT_SCOPE_LABEL, consentToken, getClient, OauthError, parseScopes, redirectMatches, type OauthClient } from "@/lib/agent/oauth";
import { consumeRateLimit } from "@/lib/security/throttle";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect an AI assistant", robots: { index: false } };

type Params = Record<string, string | undefined>;

const ERRORS: Record<string, string> = {
  expired: "That approval form expired. Start the connection again from your AI assistant.",
  signin: "Sign in, then start the connection again from your AI assistant.",
  client: "This assistant's sign-in request isn't valid. Start the connection again from the assistant.",
  role: "Only owners and admins of an organisation can connect an AI assistant to it.",
  mfa: "Turn on two-step verification in Account & security first, then connect again.",
  ip: "This organisation only allows access from approved networks, so AI assistants can't connect to it.",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ledger-paper min-h-[80vh] px-5 py-12 sm:px-8 sm:py-16">
      <div className="surface-card mx-auto max-w-lg rounded-3xl p-6 sm:p-8">{children}</div>
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <Shell>
      <h1 className="text-[24px] font-semibold tracking-tight text-fg">Can&apos;t connect</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">{text}</p>
      <p className="mt-6 text-[14px]">
        <Link href="/settings/security" className="text-accent underline underline-offset-4">
          See connected assistants
        </Link>
      </p>
    </Shell>
  );
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  if (p.error && ERRORS[p.error]) return <Problem text={ERRORS[p.error]!} />;

  const h = await headers();
  const req = new Request(`https://${h.get("host") ?? "localhost"}/oauth/authorize`);
  // Checks that must pass before we may send the person back to the assistant at all.
  if (p.response_type !== "code") return <Problem text="This sign-in request isn't supported (response_type must be code)." />;
  if (p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge ?? "")) {
    return <Problem text="This assistant didn't send a secure (PKCE S256) sign-in request, so it can't connect." />;
  }
  if (p.resource && p.resource !== mcpResource(req)) return <Problem text="This sign-in request is for a different server." />;
  // A URL client_id makes us fetch its metadata document: only do that for a signed-in person,
  // and not too often per person, so the page can't be used to make the Worker fetch at will.
  if (/^https:\/\//.test(p.client_id ?? "")) {
    const early = await getPageSession();
    if (!early) {
      const q = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "error"));
      redirect(`/auth?next=${encodeURIComponent(`/oauth/authorize?${q.toString()}`)}`);
    }
    if (!(await consumeRateLimit(`oauthcimd:${early.user.id}`, 30, 60 * 60_000)).allowed) {
      return <Problem text="Too many connection attempts. Try again in an hour." />;
    }
  }
  let client: OauthClient | null = null;
  try {
    client = await getClient(p.client_id ?? "");
  } catch (err) {
    return <Problem text={err instanceof OauthError ? err.message : ERRORS.client!} />;
  }
  if (!client || !p.redirect_uri || !redirectMatches(client.redirectUris, p.redirect_uri)) return <Problem text={ERRORS.client!} />;

  const qs = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "error"));
  const self = `/oauth/authorize?${qs.toString()}`;
  const ctx = await getPageSession();
  if (!ctx) redirect(`/auth?next=${encodeURIComponent(self)}`);

  const orgs = ctx.memberships.orgs.filter((o) => o.role === "owner" || o.role === "admin");
  if (orgs.length === 0) return <Problem text={ERRORS.role!} />;
  if (!ctx.user.mfaEnabled) {
    return (
      <Shell>
        <h1 className="text-[24px] font-semibold tracking-tight text-fg">Turn on two-step verification first</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">
          AI assistants can read your cap tables, so Stakethread only lets people with two-step verification connect one.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-5">
          <Link href="/account" className="btn btn-primary">
            Turn it on
          </Link>
          <Link href={self} className="text-[14px] text-fg underline underline-offset-4">
            I&apos;ve turned it on
          </Link>
        </div>
      </Shell>
    );
  }

  const asked = parseScopes(p.scope);
  const reads = asked.filter((s) => s !== "drafts:write");
  const shown = reads.length > 0 ? reads : (["companies:read"] as const);
  const consent = consentToken([ctx.user.id, client.clientId, p.redirect_uri, p.code_challenge!, p.resource ?? "", p.state ?? "", p.scope ?? ""]);
  let returnHost = p.redirect_uri;
  try {
    returnHost = new URL(p.redirect_uri).host || p.redirect_uri;
  } catch {
    /* shown as is */
  }

  return (
    <Shell>
      <h1 className="text-[24px] font-semibold leading-tight tracking-tight text-fg">
        Connect an app at <span className="break-all">{returnHost}</span> to Stakethread
      </h1>
      <p className="mt-2 text-[14px] text-fg-muted">
        The app calls itself <span className="font-medium text-fg-secondary">&ldquo;{client.name}&rdquo;</span>. Stakethread hasn&apos;t
        verified that name, so only continue if you started this from <span className="font-medium text-fg">{returnHost}</span>. Signed in as{" "}
        {ctx.user.email}.
      </p>

      <form method="post" action="/oauth/approve" className="mt-6 space-y-6">
        {(["client_id", "redirect_uri", "code_challenge", "state", "resource", "scope"] as const).map((k) => (
          <input key={k} type="hidden" name={k} value={k === "client_id" ? client!.clientId : (p[k] ?? "")} />
        ))}
        <input type="hidden" name="consent" value={consent} />

        {orgs.length > 1 ? (
          <label className="block">
            <span className="text-[14px] font-medium text-fg">Organisation</span>
            <select name="org" className="field mt-1.5 w-full" defaultValue={orgs[0]!.firmId}>
              {orgs.map((o) => (
                <option key={o.firmId} value={o.firmId}>
                  {o.firmName}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <input type="hidden" name="org" value={orgs[0]!.firmId} />
            <p className="text-[14px] text-fg-secondary">
              Organisation: <span className="font-medium text-fg">{orgs[0]!.firmName}</span>
            </p>
          </>
        )}

        <div>
          <h2 className="section-title text-fg">It will be able to</h2>
          <ul className="mt-2 space-y-2">
            {shown.map((s) => (
              <li key={s} className="flex items-start gap-2.5 text-[14px] text-fg-secondary">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-pos" aria-hidden />
                {AGENT_SCOPE_LABEL[s]}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2.5 text-[14px] text-fg-secondary">
            <input type="checkbox" name="allow_drafts" value="yes" className="mt-1" />
            <span>
              Also let it save board papers as drafts for review. Drafts are marked unreviewed and go on the audit trail.
            </span>
          </label>
        </div>

        <div>
          <h2 className="section-title text-fg">It will never</h2>
          <ul className="mt-2 space-y-2">
            {[
              "File anything with MCA, ROC or tax authorities",
              "Sign, approve or mark anything as reviewed",
              "Change the cap table, registers or ledger, or delete anything",
              "See PAN, Aadhaar, addresses, bank details or private notes",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-[14px] text-fg-secondary">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <p className="flex items-start gap-2 text-[13px] leading-relaxed text-fg-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Sign-in lasts one hour at a time and the connection ends after 90 days. Removing you from the organisation, or disconnecting it in
          Security &amp; API, cuts it off at once. Cap table reads are recorded on the company&apos;s audit trail.
        </p>

        <div className="flex flex-wrap items-center gap-5">
          <button type="submit" name="decision" value="allow" className="btn btn-primary">
            Connect
          </button>
          <button type="submit" name="decision" value="deny" className="text-[14px] text-fg underline underline-offset-4">
            Cancel
          </button>
        </div>
      </form>
    </Shell>
  );
}
