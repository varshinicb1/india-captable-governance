import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, type AccessContext } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { auditCacs } from "@/lib/cacs/audit";
import { listFirmClients, type FirmClient } from "@/lib/firm/store";
import { normaliseCin } from "@/lib/firm/cin";
import { listG2Records, saveG2Record } from "@/lib/registers/g2-store";
import { fetchMaster, latestSnapshots, listSnapshots, mergeSnapshots, providerStatus, saveSnapshot } from "@/lib/mca/service";
import { parseMcaPaste } from "@/lib/mca/paste";
import { buildSyncPlan } from "@/lib/mca/sync";
import { SOURCE_LABEL } from "@/lib/mca/types";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const indiaToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/**
 * MCA data for a firm's own clients: fetch master data (free OGD key, or a paid provider), read a paste from the
 * MCA V3 portal, and apply the changes the person ticks to the client's secretarial registers.
 *
 * Isolation: the active organisation's clients only, cut to the member's client scope; snapshots are stored per
 * firm. Every outside lookup and every register change is audited.
 */

async function clientFor(ctx: AccessContext, startupId: string): Promise<FirmClient | null> {
  if (!/^[0-9a-f-]{36}$/i.test(startupId)) return null;
  if (ctx.allowedStartupIds && !ctx.allowedStartupIds.has(startupId)) return null;
  return (await listFirmClients(ctx.firmId!)).find((c) => c.id === startupId) ?? null;
}

const coreName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(private|pvt|limited|ltd|llp|opc|the|india)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
const sameCompanyName = (a: string, b: string) => coreName(a) === coreName(b);

async function view(ctx: AccessContext, client: FirmClient, extra: Record<string, unknown> = {}) {
  const cin = normaliseCin(client.cin);
  const merged = mergeSnapshots(cin ? await listSnapshots(ctx.firmId!, cin) : []);
  const canWrite = ctx.permissions.has("filings:write");
  const records = merged ? await listG2Records(client.id) : [];
  const asOf = merged ? (merged.parts.directors?.asOf ?? merged.parts.master?.asOf ?? indiaToday()) : "";
  const plan = merged ? buildSyncPlan(records, merged.company, asOf) : { changes: [], notes: [] };
  if (merged?.company.name && !sameCompanyName(merged.company.name, client.name)) {
    plan.notes.unshift({ level: "warning", text: `MCA has this CIN as "${merged.company.name}", not "${client.name}". Check the CIN on the Clients tab before applying anything.` });
  }
  return json({
    client: { id: client.id, name: client.name, cin, slug: client.slug },
    providers: providerStatus(),
    mca: merged
      ? {
          company: merged.company,
          parts: Object.fromEntries(Object.entries(merged.parts).map(([k, v]) => [k, { ...v, label: SOURCE_LABEL[v!.provider] }])),
        }
      : null,
    plan: { changes: plan.changes.map(({ data: _d, ...c }) => c), notes: plan.notes },
    canWrite,
    ...extra,
  });
}

export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "filings:read");
    if (!g.ok) return g.response;
    const url = new URL(req.url);

    if (url.searchParams.get("view") === "status") {
      // Firm-wide list from saved copies only; nothing leaves Stakethread.
      const clients = (await listFirmClients(g.ctx.firmId!)).filter((c) => !g.ctx.allowedStartupIds || g.ctx.allowedStartupIds.has(c.id));
      const snaps = await latestSnapshots(g.ctx.firmId!, clients.map((c) => normaliseCin(c.cin)));
      return json({
        providers: providerStatus(),
        clients: clients.map((c) => {
          const m = mergeSnapshots(snaps.get(normaliseCin(c.cin)) ?? []);
          return {
            id: c.id,
            name: c.name,
            cin: normaliseCin(c.cin),
            mcaName: m?.company.name ?? "",
            status: m?.company.status ?? "",
            activeCompliance: m?.company.activeCompliance ?? "",
            checkedAt: m ? Object.values(m.parts).map((p) => p!.fetchedAt).sort().pop() ?? "" : "",
            hasDirectors: Boolean(m?.parts.directors),
          };
        }),
      });
    }

    const client = await clientFor(g.ctx, url.searchParams.get("startupId") ?? "");
    if (!client) return json({ error: "Client not found." }, 404);
    return view(g.ctx, client);
  } catch (err) {
    return serverError(err, "Couldn't load MCA data");
  }
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("fetch"), startupId: z.string().max(40), refresh: z.boolean().optional() }),
  z.object({ action: z.literal("paste"), startupId: z.string().max(40), text: z.string().min(20).max(60_000) }),
  z.object({ action: z.literal("apply"), startupId: z.string().max(40), keys: z.array(z.string().max(80)).min(1).max(200) }),
  z.object({ action: z.literal("fetch-all") }),
]);

export async function POST(req: Request) {
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const raw = read.body;
    const p = body.safeParse(raw);
    if (!p.success) return json({ error: "Validation failed" }, 400);
    const d = p.data;
    // Paste overwrites the firm's stored copy (which apply later writes into registers), and live
    // fetches spend the firm's shared lookup quota, so both need write access like apply.
    const needsWrite = d.action === "apply" || d.action === "paste" || d.action === "fetch-all" || (d.action === "fetch" && d.refresh === true);
    const g = await requirePermission(req, needsWrite ? "filings:write" : "filings:read");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;

    if (d.action === "fetch-all") {
      // Refreshes clients not checked in a week, a few at a time so one press can't drain the limits.
      const clients = (await listFirmClients(firmId)).filter((c) => c.cin && (!g.ctx.allowedStartupIds || g.ctx.allowedStartupIds.has(c.id)));
      const snaps = await latestSnapshots(firmId, clients.map((c) => normaliseCin(c.cin)));
      const due = clients.filter((c) => {
        const s = (snaps.get(normaliseCin(c.cin)) ?? []).find((x) => x.provider !== "paste");
        return !s || Date.now() - Date.parse(s.fetchedAt) > 7 * 86_400_000;
      });
      const batch = due.slice(0, 15);
      const results: Array<{ id: string; ok: boolean; message?: string }> = [];
      for (const c of batch) {
        const r = await fetchMaster({ firmId, userId: g.ctx.userId, cin: c.cin });
        results.push({ id: c.id, ok: r.ok && !r.stale, message: r.ok ? (r.stale ? r.error : undefined) : r.message });
        if (!r.ok && (r.reason === "not_configured" || r.reason === "rate_limited")) break;
      }
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "mca.lookup", resourceType: "mca_company", resourceId: "bulk", summary: `Checked ${results.length} client${results.length === 1 ? "" : "s"} on MCA master data` });
      return json({ checked: results.length, remaining: Math.max(0, due.length - batch.length), results });
    }

    const client = await clientFor(g.ctx, d.startupId);
    if (!client) return json({ error: "Client not found." }, 404);
    const cin = normaliseCin(client.cin);
    if (!cin) return json({ error: "Add the client's CIN first (Clients tab)." }, 400);

    if (d.action === "fetch") {
      const r = await fetchMaster({ firmId, userId: g.ctx.userId, cin, refresh: d.refresh });
      if (r.ok && !r.cached) {
        await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "mca.lookup", resourceType: "mca_company", resourceId: cin, startupId: client.id, summary: `Fetched MCA master data for ${client.name} (${cin})` });
      }
      if (!r.ok) return view(g.ctx, client, { fetch: { ok: false, reason: r.reason, message: r.message, decoded: r.decoded } });
      return view(g.ctx, client, { fetch: { ok: true, cached: r.cached, message: r.stale ? r.error : undefined } });
    }

    if (d.action === "paste") {
      const parsed = parseMcaPaste(d.text, cin);
      const pastedCin = normaliseCin(parsed.company.cin);
      if (pastedCin && pastedCin !== cin) return json({ error: `This text is for ${pastedCin}, not ${client.name} (${cin}).` }, 400);
      const { fields, directors, charges } = parsed.found;
      if (fields + directors + charges === 0) return json({ error: "Couldn't read any MCA fields. Copy the whole master data page, including the director and charge tables." }, 400);
      const covers = [...(fields ? (["master"] as const) : []), ...(directors ? (["directors"] as const) : []), ...(charges || /charge/i.test(d.text) ? (["charges"] as const) : [])];
      await saveSnapshot(firmId, { provider: "paste", fetchedAt: new Date().toISOString(), asOf: indiaToday(), covers: [...covers], company: { ...parsed.company, cin } }, g.ctx.userId);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "mca.pasted", resourceType: "mca_company", resourceId: cin, startupId: client.id, summary: `Read MCA V3 master data pasted for ${client.name}: ${fields} fields, ${directors} directors, ${charges} charges` });
      return view(g.ctx, client, { pasted: parsed.found });
    }

    // apply: recompute the plan server-side from the stored copy; the browser only says which rows to apply.
    const merged = mergeSnapshots(await listSnapshots(firmId, cin));
    if (!merged) return json({ error: "Fetch or paste MCA data first." }, 400);
    const asOf = merged.parts.directors?.asOf ?? merged.parts.master?.asOf ?? indiaToday();
    const plan = buildSyncPlan(await listG2Records(client.id), merged.company, asOf);
    const wanted = new Set(d.keys);
    const applied: string[] = [];
    const failed: Array<{ key: string; error: string }> = [];
    for (const c of plan.changes.filter((x) => wanted.has(x.key))) {
      const saved = await saveG2Record(client.id, { kind: c.kind, data: c.data, id: c.id }, g.ctx.actor);
      if (!saved || "error" in saved) {
        failed.push({ key: c.key, error: saved && "error" in saved ? saved.error : "Record changed; reload and try again." });
        continue;
      }
      applied.push(c.key);
      await appendAuditEntry({
        startupId: client.id,
        startupSlug: client.slug,
        actor: g.ctx.actor,
        action: `secretarial.${c.kind}.${c.action === "add" ? "recorded" : "updated"}`,
        resourceType: "secretarial_record",
        resourceId: saved.id,
        summary: `${c.title} from MCA data (as of ${asOf}): ${c.detail}`,
        metadata: { kind: c.kind, source: "mca", asOf },
        silentRealtime: true,
      });
    }
    return view(g.ctx, client, { applied, failed });
  } catch (err) {
    return serverError(err, "Couldn't update MCA data");
  }
}
