import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";

/** Organisation security settings: owners and admins of the organisation named by ?org= (or the active one). */
export async function requireOrgSecurityAdmin(req: Request, options: { requireVerifiedEmail?: boolean } = {}) {
  const org = new URL(req.url).searchParams.get("org");
  const firmId = org && z.string().uuid().safeParse(org).success ? org : null;
  if (org && !firmId) return { ok: false as const, response: Response.json({ error: "Organisation not found." }, { status: 404 }) };
  // Security settings must keep working on read-only plans, so a lapsed trial can still lock things down.
  return requirePermission(req, "org:update", firmId ? { firmId } : {}, { ...options, skipPlanCheck: true });
}
