import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, serverError } from "@/lib/access/http";
import { getDisclosure, submitDisclosure } from "@/lib/registers/g2-store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

/**
 * Token link a director opens to give MBP-1 (s.184(1)) and/or DIR-8 (s.164(2), Rule 14(1)).
 * The token is the only credential: it is single-use, expires in 14 days, is stored hashed, and shows only
 * the director's own name and the company's name and CIN.
 */

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const d = await getDisclosure(token);
    if (!d) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
    return NextResponse.json(d);
  } catch (err) {
    return serverError(err, "Failed to load the form");
  }
}

const text = (max = 200) => z.string().trim().max(max);
const body = z.object({
  fullName: text(160).min(2, "Type your full name"),
  place: text(80).min(2, "Enter the place"),
  interests: z
    .array(
      z.object({
        entity: text(200).min(1),
        nature: text(120).min(1),
        shareholdingPct: z.coerce.number().min(0).max(100).optional(),
        since: realDate().optional().or(z.literal("")),
      }),
    )
    .max(100)
    .default([]),
  noInterests: z.boolean().default(false),
  notDisqualified: z.boolean().default(false),
  confirm: z.literal(true, { message: "Confirm the declaration" }),
});

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const view = await getDisclosure(token);
    if (!view) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
    if (view.state !== "open") return NextResponse.json({ error: view.state === "submitted" ? "Already submitted." : "This link has expired." }, { status: 410 });
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = body.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the form" }, { status: 400 });
    const d = parsed.data;
    if ((view.kind === "dir8" || view.kind === "both") && !d.notDisqualified) {
      return NextResponse.json({ error: "DIR-8 needs the declaration that you are not disqualified. If you are, tell the company secretary instead." }, { status: 400 });
    }
    if ((view.kind === "mbp1" || view.kind === "both") && d.interests.length === 0 && !d.noInterests) {
      return NextResponse.json({ error: "List your interests, or tick that you have none." }, { status: 400 });
    }
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    const done = await submitDisclosure(token, { ...d, signedOn: today, ip, userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200) }, today);
    if (!done) return NextResponse.json({ error: "This link has expired or was already used." }, { status: 410 });
    await appendAuditEntry({
      startupId: done.startupId,
      actor: `${d.fullName} (director, by link)`,
      action: "secretarial.disclosure.submitted",
      resourceType: "secretarial_record",
      resourceId: done.directorId,
      summary: `${d.fullName} submitted ${done.kind === "both" ? "MBP-1 and DIR-8" : done.kind.toUpperCase()}`,
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Failed to submit");
  }
}
