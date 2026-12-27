import { NextResponse } from "next/server";
import { blockLimitedCreate, requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import {
  deleteSampleCompanies,
  listSampleCompanies,
  sampleStagesFor,
  seedSampleCompany,
} from "@/lib/onboarding/sample-company";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

function firmKind(ctx: { firmId: string | null; memberships: { orgs: { firmId: string; firmKind: string }[] } }) {
  return ctx.memberships.orgs.find((o) => o.firmId === ctx.firmId)?.firmKind ?? "practice";
}

/** Sample companies in the active organisation, and how many the guided tour still wants to create. */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "company:read");
    if (!g.ok) return g.response;
    if (!g.ctx.firmId) return NextResponse.json({ kind: "practice", samples: [], remaining: 0 });
    const kind = firmKind(g.ctx);
    const samples = await listSampleCompanies(g.ctx.firmId);
    const remaining = Math.max(0, sampleStagesFor(kind).length - samples.length);
    return NextResponse.json({ kind, samples, remaining }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Sample companies");
  }
}

/**
 * Creates the next sample company for the active organisation (one per call, so each request stays
 * inside the Workers free-plan subrequest limit). Only ever writes into the caller's own organisation.
 */
export async function POST(req: Request) {
  try {
    const g = await requirePermission(req, "company:create");
    if (!g.ok) return g.response;
    const limited = blockLimitedCreate(g.ctx);
    if (limited) return limited;
    const firmId = g.ctx.firmId;
    if (!firmId) return NextResponse.json({ error: "No organisation to add a sample to." }, { status: 400 });
    const kind = firmKind(g.ctx);
    const stages = sampleStagesFor(kind);
    const existing = await listSampleCompanies(firmId);
    if (existing.length >= stages.length) {
      return NextResponse.json({ kind, created: null, samples: existing, remaining: 0 });
    }
    const avoid = new Set(existing.map((s) => s.name.split(" ")[0]!));
    const created = await seedSampleCompany({ firmId, stage: stages[existing.length]!, actor: g.ctx.actor, avoidNames: avoid });
    const samples = [...existing, created];
    logger.info("onboarding.sample_created", { firmId, stage: created.stage });
    return NextResponse.json({ kind, created, samples, remaining: stages.length - samples.length }, { status: 201 });
  } catch (err) {
    return serverError(err, "Create sample company");
  }
}

/** Removes the sample companies from the active organisation. Real companies are never touched. */
export async function DELETE(req: Request) {
  try {
    const g = await requirePermission(req, "company:delete");
    if (!g.ok) return g.response;
    if (!g.ctx.firmId) return NextResponse.json({ removed: 0 });
    const removed = await deleteSampleCompanies(g.ctx.firmId);
    return NextResponse.json({ removed });
  } catch (err) {
    return serverError(err, "Remove sample companies");
  }
}
