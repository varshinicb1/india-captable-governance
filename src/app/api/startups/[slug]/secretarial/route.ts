import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { archiveG2Record, createDisclosureLink, listDisclosures, listG2Records, saveG2Record } from "@/lib/registers/g2-store";
import { executeBuyback } from "@/lib/registers/buyback";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { G2_KINDS } from "@/lib/registers/g2-schema";

/** Secretarial records for one cap-table company: directors and KMP, charges, MBP-2/MBP-4, SH-3, SH-10, auditor, DPT-3, MSME-1, Form DI, profile. */

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "filings:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const [records, disclosures] = await Promise.all([listG2Records(g.ctx.startup!.id), listDisclosures(g.ctx.startup!.id)]);
    return NextResponse.json({ records, disclosures });
  } catch (err) {
    return serverError(err, "Failed to load secretarial records");
  }
}

const disclosureBody = z.object({
  action: z.literal("disclosure-link"),
  directorId: z.string().max(40),
  kind: z.enum(["mbp1", "dir8", "both"]).default("both"),
});
const buybackBody = z.object({
  action: z.literal("buyback-execute"),
  buybackId: z.string().max(40),
  date: realDate(),
  lines: z.array(z.object({ instrumentId: z.string().uuid(), quantity: z.number().positive().max(1e12) })).min(1).max(500),
});

const body = z.object({
  kind: z.enum(G2_KINDS as [string, ...string[]]),
  id: z.string().max(40).optional(),
  data: z.record(z.string(), z.unknown()),
});

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "filings:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const raw = read.body as Record<string, unknown> | null;
    const startup0 = g.ctx.startup!;
    if (raw?.action === "disclosure-link") {
      const p = disclosureBody.safeParse(raw);
      if (!p.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
      const link = await createDisclosureLink(startup0.id, p.data.directorId, p.data.kind, g.ctx.actor);
      if (!link) return NextResponse.json({ error: "Director not found" }, { status: 404 });
      await appendAuditEntry({
        startupId: startup0.id,
        startupSlug: startup0.slug,
        actor: g.ctx.actor,
        action: "secretarial.disclosure.link_created",
        resourceType: "secretarial_record",
        resourceId: p.data.directorId,
        summary: `Created a ${p.data.kind === "both" ? "MBP-1 and DIR-8" : p.data.kind.toUpperCase()} disclosure link for a director`,
        silentRealtime: true,
      });
      return NextResponse.json({ path: `/disclose/${link.token}`, expiresAt: link.expiresAt }, { status: 201 });
    }
    if (raw?.action === "buyback-execute") {
      const cap = await requirePermission(req, "captable:write", { startupSlug: slug });
      if (!cap.ok) return cap.response;
      const p = buybackBody.safeParse(raw);
      if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
      const r = await executeBuyback(startup0, p.data.buybackId, p.data.lines, p.data.date);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
      await appendAuditEntry({
        startupId: startup0.id,
        startupSlug: startup0.slug,
        actor: g.ctx.actor,
        action: "shares.bought_back",
        resourceType: "secretarial_record",
        resourceId: p.data.buybackId,
        summary: `Recorded a buyback of ${r.cancelled.toLocaleString("en-IN")} shares on ${p.data.date} (s.68)`,
        silentRealtime: true,
      });
      publishGovernanceEvent({ type: "register.updated", startupSlug: startup0.slug, summary: `${r.cancelled.toLocaleString("en-IN")} shares bought back`, actor: g.ctx.actor });
      return NextResponse.json({ ok: true, cancelled: r.cancelled });
    }
    const parsed = body.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    const startup = g.ctx.startup!;
    const saved = await saveG2Record(startup.id, parsed.data as Parameters<typeof saveG2Record>[1], g.ctx.actor);
    if (saved === null) return NextResponse.json({ error: "Record not found" }, { status: 404 });
    if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: 400 });
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: `secretarial.${saved.kind}.${parsed.data.id ? "updated" : "recorded"}`,
      resourceType: "secretarial_record",
      resourceId: saved.id,
      summary: `${parsed.data.id ? "Updated" : "Recorded"} a ${saved.kind.replace("_", " ")} record`,
      metadata: { kind: saved.kind },
      silentRealtime: true,
    });
    return NextResponse.json({ record: saved }, { status: parsed.data.id ? 200 : 201 });
  } catch (err) {
    return serverError(err, "Failed to save the record");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "filings:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const startup = g.ctx.startup!;
    const ok = await archiveG2Record(startup.id, id);
    if (!ok) return NextResponse.json({ error: "Record not found" }, { status: 404 });
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "secretarial.record.archived",
      resourceType: "secretarial_record",
      resourceId: id,
      summary: "Archived a secretarial record (kept for the audit trail)",
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Failed to archive the record");
  }
}
