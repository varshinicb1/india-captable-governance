import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { gateFeature } from "@/lib/billing/gates";
import { appBaseUrl } from "@/lib/email/mailer";
import { getFile } from "@/lib/files/vault";
import { UUID_RE } from "@/lib/dataroom/share-access";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { ACCESS_MODES, CATEGORY_LABELS, INVESTOR_CATEGORIES, MODE_LABELS } from "@/lib/investor/categories";
import { loadAdminState } from "@/lib/investor/admin";
import { createLink, decideRequest, revokeLink, setRule, shareFile, unshareFile } from "@/lib/investor/store";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };

/** Investor access settings for one company: who sees the cap table, requests, share links, shared files, views. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    return NextResponse.json(await loadAdminState(g.ctx.startup!), { headers: noStore });
  } catch (err) {
    return serverError(err, "Investor access settings");
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set_rule"), category: z.enum(INVESTOR_CATEGORIES), mode: z.enum(ACCESS_MODES) }),
  z.object({ action: z.literal("decide"), requestId: z.string().uuid(), decision: z.enum(["approved", "denied", "revoked"]) }),
  z.object({ action: z.literal("create_link"), label: z.string().trim().min(1, "Say who the link is for.").max(80), days: z.number().int().min(1).max(90).default(14) }),
  z.object({ action: z.literal("revoke_link"), id: z.string().uuid() }),
  z.object({ action: z.literal("share_file"), fileId: z.string().regex(UUID_RE), kind: z.enum(["mis", "document"]) }),
  z.object({ action: z.literal("unshare_file"), fileId: z.string().regex(UUID_RE) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, actionSchema);
    if (!parsed.ok) return parsed.response;
    const startup = g.ctx.startup!;
    const d = parsed.data;
    const audit = (action: string, resourceType: string, resourceId: string, summary: string, metadata: Record<string, unknown> = {}) =>
      appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor: g.ctx.actor, action, resourceType, resourceId, summary, metadata, silentRealtime: true });

    switch (d.action) {
      case "set_rule": {
        if (d.mode === "auto") {
          const blocked = await gateFeature(startup.firmId, "investorAutoAccess");
          if (blocked) return blocked;
        }
        await setRule(startup.id, d.category, d.mode, g.ctx.actor);
        await audit("investor.rule_changed", "cap_table_access", startup.id, `${CATEGORY_LABELS[d.category]}: ${MODE_LABELS[d.mode].toLowerCase()}`, { category: d.category, mode: d.mode });
        break;
      }
      case "decide": {
        const r = await decideRequest({ startupId: startup.id, requestId: d.requestId, status: d.decision, by: g.ctx.actor });
        if (!r) return NextResponse.json({ error: "Request not found." }, { status: 404, headers: noStore });
        const verb = d.decision === "approved" ? "approved" : d.decision === "denied" ? "declined" : "withdrew";
        await audit(`investor.access_${d.decision}`, "cap_table_access", r.id, `${g.ctx.name} ${verb} cap table access for ${r.holder}`, { holder: r.holder, userId: r.userId });
        const { notifyUsers } = await import("@/lib/portal/requests");
        await notifyUsers([r.userId], {
          kind: "investor_access_decision",
          dedupeKey: `inv-dec:${r.id}:${d.decision}`,
          title:
            d.decision === "approved"
              ? `${startup.name} opened its cap table to you`
              : d.decision === "denied"
                ? `${startup.name} declined your cap table request`
                : `${startup.name} closed its cap table to you`,
          body: d.decision === "approved" ? "Open it from your investor view." : "Your own holdings and certificates are still there.",
          url: `/investor/${startup.slug}`,
          severity: "info",
        });
        break;
      }
      case "create_link": {
        const blocked = await gateFeature(startup.firmId, "capTableLink");
        if (blocked) return blocked;
        const { link, token } = await createLink({ startupId: startup.id, label: d.label, days: d.days, by: g.ctx.actor });
        await audit("investor.link_created", "cap_table_link", link.id, `Cap table share link made for "${link.label}" (${d.days} days)`, { label: link.label, expiresAt: link.expiresAt });
        // The full link is returned once; only its hash is stored.
        return NextResponse.json({ link, url: `${appBaseUrl(req)}/captable/${token}` }, { status: 201, headers: noStore });
      }
      case "revoke_link": {
        if (!(await revokeLink(startup.id, d.id))) return NextResponse.json({ error: "Link not found." }, { status: 404, headers: noStore });
        await audit("investor.link_revoked", "cap_table_link", d.id, "Cap table share link switched off");
        break;
      }
      case "share_file": {
        const found = await getFile(d.fileId);
        if (!found || found.file.deletedAt || found.file.startupId !== startup.id) return NextResponse.json({ error: "File not found." }, { status: 404, headers: noStore });
        await shareFile(startup.id, d.fileId, d.kind, g.ctx.actor);
        await audit("investor.file_shared", "file", d.fileId, `Shared "${found.file.name}" with investors${d.kind === "mis" ? " as an MIS report" : ""}`, { kind: d.kind });
        if (d.kind === "mis") {
          const { getDb, schema } = await import("@/db");
          const { and, eq } = await import("drizzle-orm");
          const db = await getDb();
          const investors = await db
            .select({ userId: schema.companyMemberships.userId })
            .from(schema.companyMemberships)
            .where(and(eq(schema.companyMemberships.startupId, startup.id), eq(schema.companyMemberships.role, "investor")));
          const { notifyUsers } = await import("@/lib/portal/requests");
          await notifyUsers(
            investors.map((i) => i.userId),
            { kind: "investor_mis", dedupeKey: `inv-mis:${d.fileId}`, title: `${startup.name}: new MIS report`, body: found.file.name, url: `/investor/${startup.slug}`, severity: "info" },
          );
        }
        break;
      }
      case "unshare_file": {
        if (!(await unshareFile(startup.id, d.fileId))) return NextResponse.json({ error: "That file isn't shared." }, { status: 404, headers: noStore });
        await audit("investor.file_unshared", "file", d.fileId, "Stopped sharing a file with investors");
        break;
      }
    }
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Change investor access");
  }
}
