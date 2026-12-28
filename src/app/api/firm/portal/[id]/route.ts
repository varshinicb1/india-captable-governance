import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson } from "@/lib/access/http";
import { maxUploadBytes } from "@/lib/files/policy";
import { deletePortalFile, getPortalFile, listPortalFiles, signDownload, uploadPortalFile } from "@/lib/client-portal/files";
import { auditPortal, json, planRequired, portalErrorResponse, portalPlan, readUpload } from "@/lib/client-portal/http";
import { CLIENT_KINDS, FOLDER_LABELS, isPortalFolder, maskContact } from "@/lib/client-portal/rules";
import {
  addContact,
  getClientForFirm,
  getFirmSlug,
  listAccessLog,
  listContacts,
  logAccess,
  removeContact,
  staffMayOpenPortal,
  updatePortalClient,
} from "@/lib/client-portal/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Loads the client only when it belongs to the caller's active organisation (404 otherwise). */
async function load(req: Request, ctx: Ctx, perm: "documents:read" | "documents:write" | "documents:delete", skipPlanCheck = false) {
  // Taking access away (removing a contact, closing a portal) must work even when the workspace is read-only.
  const g = await requirePermission(req, perm, {}, { skipPlanCheck });
  if (!g.ok) return { ok: false as const, response: g.response };
  if (!g.ctx.firmId || !g.ctx.orgRole) return { ok: false as const, response: json({ error: "Client not found." }, 404) };
  const client = await getClientForFirm(g.ctx.firmId, (await ctx.params).id);
  if (!client || !staffMayOpenPortal(g.ctx.allowedStartupIds, client.startupId)) return { ok: false as const, response: json({ error: "Client not found." }, 404) };
  return { ok: true as const, g: g.ctx, client };
}

export async function GET(req: Request, ctx: Ctx) {
  try {
    const l = await load(req, ctx, "documents:read");
    if (!l.ok) return l.response;
    const [contacts, files, log, firmSlug] = await Promise.all([
      listContacts(l.client.id),
      listPortalFiles(l.client.id),
      listAccessLog(l.client.firmId, l.client.id, 100),
      getFirmSlug(l.client.firmId),
    ]);
    return json({
      client: l.client,
      portalPath: firmSlug ? `/${firmSlug}/${l.client.slug}` : null,
      contacts,
      files,
      log,
    });
  } catch (err) {
    return portalErrorResponse(err, "Client portal detail");
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    name: z.string().min(2).max(160).optional(),
    kind: z.enum(CLIENT_KINDS).optional(),
    slug: z.string().min(2).max(48).optional(),
    reference: z.string().max(80).optional(),
    status: z.enum(["active", "archived"]).optional(),
  }),
  z.object({ action: z.literal("add_contact"), kind: z.enum(["email", "phone"]), value: z.string().min(3).max(254), label: z.string().max(80).optional() }),
  z.object({ action: z.literal("remove_contact"), contactId: z.string().uuid() }),
  z.object({ action: z.literal("link"), fileId: z.string().uuid(), inline: z.boolean().optional() }),
  z.object({ action: z.literal("delete_file"), fileId: z.string().uuid() }),
]);

export async function POST(req: Request, ctx: Ctx) {
  try {
    const parsed = await parseJson(req, Body);
    if (!parsed.ok) return parsed.response;
    const b = parsed.data;
    const perm = b.action === "link" ? "documents:read" : b.action === "delete_file" ? "documents:delete" : "documents:write";
    const revoking = b.action === "remove_contact" || (b.action === "update" && b.status === "archived" && Object.keys(b).length === 2);
    const l = await load(req, ctx, perm, revoking);
    if (!l.ok) return l.response;
    const { client, g } = l;

    if (b.action === "link") {
      const found = await getPortalFile(client, b.fileId);
      if (!found) return json({ error: "File not found." }, 404);
      const t = signDownload({ f: found.file.id, c: client.id, s: `staff:${g.userId}` });
      return json({ url: `/api/client-portal/download?t=${encodeURIComponent(t)}${b.inline ? "&view=1" : ""}` });
    }
    if (b.action === "delete_file") {
      const file = await deletePortalFile(client, b.fileId, g.actor);
      await logAccess({ firmId: client.firmId, clientId: client.id, actor: g.actor, actorKind: "staff", action: "file.deleted", fileId: file.id, detail: file.name, req });
      await auditPortal(client, g, "file_deleted", `Deleted "${file.name}" from ${client.name}'s portal`, { fileId: file.id }, req, file);
      return json({ ok: true });
    }

    // Changes to who can sign in and to the client itself need the plan (removing access never does).
    if (!revoking) {
      const plan = await portalPlan(client.firmId);
      if (!plan.enabled) return planRequired(plan);
    }
    if (b.action === "update") {
      const updated = await updatePortalClient(client, b);
      await auditPortal(updated, g, "client_updated", `Updated client "${updated.name}"${b.status ? ` (${b.status})` : ""}`, {}, req);
      return json({ client: updated });
    }
    if (b.action === "add_contact") {
      const c = await addContact(client.id, b.kind, b.value, b.label);
      await logAccess({ firmId: client.firmId, clientId: client.id, actor: g.actor, actorKind: "staff", action: "contact.added", detail: c.masked, req });
      await auditPortal(client, g, "contact_added", `Allowed ${c.masked} to sign in to ${client.name}'s portal`, { contactId: c.id, kind: c.kind }, req);
      return json({ contact: c }, 201);
    }
    const contacts = await listContacts(client.id);
    const gone = contacts.find((c) => c.id === b.contactId);
    if (!(await removeContact(client.id, b.contactId)) || !gone) return json({ error: "Not found." }, 404);
    await logAccess({ firmId: client.firmId, clientId: client.id, actor: g.actor, actorKind: "staff", action: "contact.removed", detail: gone.masked, req });
    await auditPortal(client, g, "contact_removed", `Removed ${maskContact(gone.kind, gone.value)} from ${client.name}'s portal; their sessions ended`, { contactId: gone.id }, req);
    return json({ ok: true });
  } catch (err) {
    return portalErrorResponse(err, "Client portal update");
  }
}

/** Upload a document into the client's portal (multipart: file, folder, fy, note). */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const l = await load(req, ctx, "documents:write");
    if (!l.ok) return l.response;
    const { client, g } = l;
    const plan = await portalPlan(client.firmId);
    if (!plan.enabled) return planRequired(plan);
    const up = await readUpload(req, maxUploadBytes());
    if ("error" in up) return json({ error: up.error }, up.status);
    const folderRaw = up.form.get("folder");
    const folder = isPortalFolder(folderRaw) && folderRaw !== "from_client" ? folderRaw : "other";
    const file = await uploadPortalFile({
      client,
      filename: up.file.name,
      bytes: new Uint8Array(await up.file.arrayBuffer()),
      folder,
      fy: String(up.form.get("fy") ?? ""),
      note: String(up.form.get("note") ?? ""),
      via: "firm",
      by: g.actor,
      quotaBytes: plan.quotaBytes,
    });
    await logAccess({ firmId: client.firmId, clientId: client.id, actor: g.actor, actorKind: "staff", action: "file.uploaded", fileId: file.id, detail: `${file.name} (${FOLDER_LABELS[folder]})`, req });
    await auditPortal(client, g, "file_uploaded", `Shared "${file.name}" in ${client.name}'s portal`, { fileId: file.id, sizeBytes: file.sizeBytes }, req, file);
    return json({ file }, 201);
  } catch (err) {
    return portalErrorResponse(err, "Client portal upload");
  }
}
