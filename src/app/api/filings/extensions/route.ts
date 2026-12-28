import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { CALENDAR_KEY, applyOverrideToCalendar, archiveOverride, listOverrides, saveOverride } from "@/lib/registers/g2-store";
import { isPlatformAdmin } from "@/lib/filings/platform-admin";
import { standardDueDate } from "@/lib/filings/statutory-calendar";

/**
 * Due-date extensions for the statutory calendar. An organisation's admins extend dates for their own companies;
 * platform operators publish a government extension once for every company.
 */

export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "compliance:read");
    if (!g.ok) return g.response;
    return NextResponse.json({ overrides: await listOverrides(g.ctx.firmId), platformAdmin: isPlatformAdmin(g.ctx.user) });
  } catch (err) {
    return serverError(err, "Failed to load extensions");
  }
}

const body = z.object({
  scope: z.enum(["firm", "platform"]).default("firm"),
  calendarKey: z.string().regex(CALENDAR_KEY, "Pick a deadline"),
  dueDate: realDate(),
  reference: z.string().trim().max(160).default(""),
});

export async function POST(req: Request) {
  try {
    const g = await requirePermission(req, "compliance:manage");
    if (!g.ok) return g.response;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = body.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    const { scope, calendarKey, dueDate, reference } = parsed.data;
    if (scope === "platform" && !isPlatformAdmin(g.ctx.user)) {
      return NextResponse.json({ error: "Only Stakethread operators can extend a date for every company." }, { status: 403 });
    }
    if (!standardDueDate(calendarKey)) return NextResponse.json({ error: "Unknown deadline" }, { status: 400 });
    const result = await saveOverride({ scope, firmId: g.ctx.firmId, calendarKey, dueDate, reference }, g.ctx.actor);
    logger.info("filings.extension.saved", { scope, calendarKey, dueDate, moved: result.moved, firmId: scope === "firm" ? g.ctx.firmId : null });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return serverError(err, "Failed to save the extension");
  }
}

export async function DELETE(req: Request) {
  try {
    const g = await requirePermission(req, "compliance:manage");
    if (!g.ok) return g.response;
    const url = new URL(req.url);
    const id = url.searchParams.get("id") ?? "";
    const scope = url.searchParams.get("scope") === "platform" ? "platform" : "firm";
    if (scope === "platform" && !isPlatformAdmin(g.ctx.user)) {
      return NextResponse.json({ error: "Only Stakethread operators can remove a platform extension." }, { status: 403 });
    }
    const key = await archiveOverride(id, scope, g.ctx.firmId);
    if (!key) return NextResponse.json({ error: "Extension not found" }, { status: 404 });
    // Put the standard date back (a platform extension, if one remains, wins for firm rows on the next refresh).
    const standard = standardDueDate(key);
    if (standard) await applyOverrideToCalendar(key, standard, scope === "firm" ? g.ctx.firmId : null);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Failed to remove the extension");
  }
}
