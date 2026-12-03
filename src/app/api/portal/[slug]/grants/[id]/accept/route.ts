import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { clientIpFromRequest } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { grantHash, loadHolderView, recordAcceptance } from "@/lib/portal/store";

const bodySchema = z.object({
  typedName: z.string().trim().min(2, "Type your full name to accept").max(160),
  agree: z.literal(true, { message: "Tick the box to confirm you have read the grant" }),
  /** The terms the person saw. If the grant changed since the page loaded, they must look again. */
  termsHash: z.string().regex(/^[0-9a-f]{64}$/, "Reload the page and try again"),
});

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Click-to-accept an option grant. Only the grant's own holder can accept it: the grant must be one
 * of the instruments in their own portal view, which is built from their membership's holder name.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await ctx.params;
    const g = await requirePermission(req, "holdings:read_own", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;

    const view = await loadHolderView(g.ctx);
    const grant = view?.equity.grants.find((x) => x.id === id);
    // Same answer for "not yours" and "doesn't exist", so grant ids can't be probed.
    if (!view || !grant) return NextResponse.json({ error: "Grant not found.", code: "not_found" }, { status: 404 });

    const hash = grantHash(grant);
    if (hash !== parsed.data.termsHash) {
      return NextResponse.json(
        { error: "This grant was changed after you opened it. Reload the page to see the latest terms.", code: "terms_changed" },
        { status: 409 },
      );
    }
    const typed = parsed.data.typedName.trim().replace(/\s+/g, " ");
    if (norm(typed) !== norm(g.ctx.user.name) && norm(typed) !== norm(view.holder)) {
      return NextResponse.json(
        { error: `Type your name as it appears on your account (${g.ctx.user.name}).`, code: "name_mismatch" },
        { status: 400 },
      );
    }

    const startup = g.ctx.startup!;
    const { row, created } = await recordAcceptance({
      startupId: startup.id,
      grant,
      holder: view.holder,
      userId: g.ctx.userId,
      typedName: typed,
      ipAddress: clientIpFromRequest(req).slice(0, 64),
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
    });
    if (created) {
      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor: g.ctx.actor,
        action: "grant.accepted",
        resourceType: "instrument",
        resourceId: grant.id,
        summary: `${view.holder} accepted ${grant.granted.toLocaleString("en-IN")} options (${grant.series}) online`,
        metadata: { termsHash: hash, typedName: typed, acceptanceId: row.id },
      });
    }
    return NextResponse.json(
      { acceptance: { id: row.id, acceptedAt: row.acceptedAt, typedName: row.typedName, termsHash: row.termsHash }, created },
      { status: created ? 201 : 200, headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "Accept option grant");
  }
}
