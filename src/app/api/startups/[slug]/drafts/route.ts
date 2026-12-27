import { saveOnce } from "@/lib/save-once";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { renderDraft } from "@/lib/drafts";
import { polishDraft } from "@/lib/ai";
import { createDraftSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "drafts:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body;
    return await saveOnce(req, g.ctx.userId, "draft", read.body, async () => {
      const parsed = createDraftSchema.safeParse(body);
      if (!parsed.success) return refuseFields(parsed.error);

      const inputs = {
        ...parsed.data.inputs,
        companyName: parsed.data.inputs.companyName || startup.name,
        cin: parsed.data.inputs.cin || startup.cin,
      };

      const rendered = renderDraft(parsed.data.type, inputs);
      let finalBody = rendered.body;
      let generator = "local-template";

      if (parsed.data.useAiPolish) {
        const polished = await polishDraft(rendered.body);
        finalBody = polished.body;
        generator = polished.generator;
      }

      const draftId = crypto.randomUUID();
      const db = await getDb();
      const [created] = await db
        .insert(schema.drafts)
        .values({
          id: draftId,
          startupId: startup.id,
          type: parsed.data.type,
          title: rendered.title,
          inputs: inputs as unknown as Record<string, string>,
          body: finalBody,
          generator,
          status: "draft",
        })
        .returning();

      const actor = g.ctx.actor;

      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor,
        action: "draft.created",
        resourceType: "draft",
        resourceId: draftId,
        summary: `Generated secretarial draft "${rendered.title}" (${parsed.data.type}) for ${startup.name}`,
        metadata: { type: parsed.data.type, generator, humanReviewRequired: true },
        silentRealtime: true,
      });
      publishGovernanceEvent({
        type: "draft.created",
        startupSlug: startup.slug,
        summary: `Generated draft "${rendered.title}" on ${startup.name}`,
        actor,
      });

      return NextResponse.json({ draft: created }, { status: 201 });
    });
  } catch (err) {
    return serverError(err, "Failed to generate draft");
  }
}
