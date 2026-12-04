import { z } from "zod";
import { parseJson } from "@/lib/access/http";
import { maxUploadBytes } from "@/lib/files/policy";
import { getPortalSession } from "@/lib/client-portal/auth";
import { CLIENT_UPLOADS_PER_DAY, getPortalFile, signDownload, uploadPortalFile } from "@/lib/client-portal/files";
import { auditPortal, json, portalGuest, portalErrorResponse, portalPlan, readUpload } from "@/lib/client-portal/http";
import { logAccess, resolvePortalAddress } from "@/lib/client-portal/store";
import { consumeRateLimit } from "@/lib/security/throttle";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ firm: string; client: string }> };

/** The portal session, only when it belongs to the client at this address. */
async function session(req: Request, ctx: Ctx) {
  const { firm, client } = await ctx.params;
  const [address, s] = await Promise.all([resolvePortalAddress(firm, client), getPortalSession(req)]);
  if (!address || !s || s.client.id !== address.client.id) return null;
  return s;
}

const Body = z.object({ fileId: z.string().uuid(), inline: z.boolean().optional() });

/** A 5-minute download link for one of this client's files, bound to this portal session. */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const s = await session(req, ctx);
    if (!s) return json({ error: "Sign in to see your documents." }, 401);
    const parsed = await parseJson(req, Body);
    if (!parsed.ok) return parsed.response;
    const found = await getPortalFile(s.client, parsed.data.fileId);
    if (!found) return json({ error: "File not found." }, 404);
    const t = signDownload({ f: found.file.id, c: s.client.id, s: s.sessionId });
    return json({ url: `/api/client-portal/download?t=${encodeURIComponent(t)}${parsed.data.inline ? "&view=1" : ""}` });
  } catch (err) {
    return portalErrorResponse(err, "Client portal link");
  }
}

/** The client sends a document to the firm (lands in "Sent by you"). */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const s = await session(req, ctx);
    if (!s) return json({ error: "Sign in to send documents." }, 401);
    const plan = await portalPlan(s.client.firmId);
    if (!plan.enabled) return json({ error: "Your CA/CS firm hasn't switched on uploads from clients." }, 403);
    const rl = await consumeRateLimit(`cp:upload:${s.client.id}`, CLIENT_UPLOADS_PER_DAY, 86_400_000);
    if (!rl.allowed) return json({ error: `You can send up to ${CLIENT_UPLOADS_PER_DAY} files a day. Try again tomorrow.` }, 429);
    const up = await readUpload(req, maxUploadBytes());
    if ("error" in up) return json({ error: up.error }, up.status);
    const file = await uploadPortalFile({
      client: s.client,
      filename: up.file.name,
      bytes: new Uint8Array(await up.file.arrayBuffer()),
      folder: "from_client",
      note: String(up.form.get("note") ?? ""),
      via: "client",
      by: s.actor,
      quotaBytes: plan.quotaBytes,
    });
    await logAccess({ firmId: s.client.firmId, clientId: s.client.id, actor: s.actor, actorKind: "client", action: "file.uploaded", fileId: file.id, detail: file.name, req });
    await auditPortal(s.client, portalGuest(s.client, s.actor), "client_upload", `${s.client.name} sent "${file.name}" through their portal`, { fileId: file.id, sizeBytes: file.sizeBytes }, req, file);
    return json({ file }, 201);
  } catch (err) {
    return portalErrorResponse(err, "Client portal upload");
  }
}
