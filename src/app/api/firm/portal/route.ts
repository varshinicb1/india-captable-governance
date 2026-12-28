import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson } from "@/lib/access/http";
import { listFirmClients } from "@/lib/firm/store";
import { smsProvider } from "@/lib/client-portal/sms";
import { isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { CLIENT_KINDS } from "@/lib/client-portal/rules";
import { firmStorageUsed } from "@/lib/client-portal/files";
import { auditPortal, json, planRequired, portalErrorResponse, portalPlan } from "@/lib/client-portal/http";
import { addContact, createPortalClient, ensureFirmSlug, listPortalClients, setFirmSlug, staffMayOpenPortal } from "@/lib/client-portal/store";

export const dynamic = "force-dynamic";

/**
 * Client portals of the caller's active organisation: every client (companies and non-companies), the firm's
 * web address, storage used against the plan's quota, and which sign-in methods are switched on.
 * Organisation members only (documents:read); a company-only user has no organisation and gets 403.
 */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "documents:read");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId;
    if (!firmId || !g.ctx.orgRole) return json({ error: "Client portals belong to a CA/CS firm workspace." }, 403);
    const firmName = g.ctx.memberships.orgs.find((o) => o.firmId === firmId)?.firmName ?? "firm";
    const [slug, clients, companies, plan, used] = await Promise.all([
      ensureFirmSlug(firmId, firmName),
      listPortalClients(firmId),
      listFirmClients(firmId),
      portalPlan(firmId),
      firmStorageUsed(firmId),
    ]);
    const p = g.ctx.permissions;
    return json({
      firm: { id: firmId, name: firmName, slug },
      clients: clients.filter((c) => staffMayOpenPortal(g.ctx.allowedStartupIds, c.startupId)),
      companies: companies.filter((c) => staffMayOpenPortal(g.ctx.allowedStartupIds, c.id)).map((c) => ({ id: c.id, name: c.name, cin: c.cin })),
      plan,
      storage: { usedBytes: used, quotaBytes: plan.quotaBytes },
      signIn: { email: true, sms: Boolean(smsProvider()), google: isGoogleOAuthConfigured() },
      can: { manage: p.has("documents:write") && plan.enabled, upload: p.has("documents:write") && plan.enabled, delete: p.has("documents:delete"), revoke: p.has("documents:write"), rename: p.has("org:update") },
    });
  } catch (err) {
    return portalErrorResponse(err, "Client portal list");
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_client"),
    name: z.string().min(2).max(160),
    kind: z.enum(CLIENT_KINDS),
    slug: z.string().max(48).optional(),
    startupId: z.string().uuid().nullish(),
    reference: z.string().max(80).optional(),
    emails: z.array(z.string().max(254)).max(10).optional(),
    phones: z.array(z.string().max(20)).max(10).optional(),
  }),
  z.object({ action: z.literal("set_slug"), slug: z.string().min(3).max(48) }),
]);

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, Body);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    if (body.action === "set_slug") {
      const g = await requirePermission(req, "org:update");
      if (!g.ok) return g.response;
      if (!g.ctx.firmId || !g.ctx.orgRole) return json({ error: "Client portals belong to a CA/CS firm workspace." }, 403);
      const slug = await setFirmSlug(g.ctx.firmId, body.slug);
      return json({ slug });
    }

    const g = await requirePermission(req, "documents:write");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId;
    if (!firmId || !g.ctx.orgRole) return json({ error: "Client portals belong to a CA/CS firm workspace." }, 403);
    if (!staffMayOpenPortal(g.ctx.allowedStartupIds, body.startupId ?? null)) {
      return body.startupId ? json({ error: "Company not found." }, 404) : json({ error: "You can only add portals for the companies you work on. Pick a company." }, 403);
    }
    const plan = await portalPlan(firmId);
    if (!plan.enabled) return planRequired(plan);
    const client = await createPortalClient({
      firmId,
      name: body.name,
      kind: body.kind,
      slug: body.slug || undefined,
      startupId: body.startupId ?? null,
      reference: body.reference,
      createdBy: g.ctx.actor,
    });
    const problems: string[] = [];
    for (const e of body.emails ?? []) if (e.trim()) await addContact(client.id, "email", e).catch((err: Error) => problems.push(`${e}: ${err.message}`));
    for (const ph of body.phones ?? []) if (ph.trim()) await addContact(client.id, "phone", ph).catch((err: Error) => problems.push(`${ph}: ${err.message}`));
    await auditPortal(client, g.ctx, "client_created", `Added client "${client.name}" (${client.kind}) with a private portal`, {}, req);
    return json({ client, problems }, 201);
  } catch (err) {
    return portalErrorResponse(err, "Client portal create");
  }
}
