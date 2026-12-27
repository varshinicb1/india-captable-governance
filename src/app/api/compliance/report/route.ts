import { NextResponse } from "next/server";
import { getDataScope } from "@/lib/access/accounts";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getComplianceSnapshot } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const url = new URL(req.url);
    const format = url.searchParams.get("format") === "json" ? "json" : "markdown";
    const snap = await getComplianceSnapshot(await getDataScope(g.ctx.user.id, "compliance:read", g.ctx.blockedFirms));

    if (format === "json") {
      return new NextResponse(JSON.stringify(snap, null, 2), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="stakethread-governance-dpdp-pack.json"`,
        },
      });
    }

    const lines: string[] = [
      `# Stakethread — Governance, Secretarial & DPDP Readiness Pack`,
      ``,
      `> **${snap.disclaimer}**`,
      ``,
      `- **Generated At**: ${snap.generatedAt}`,
      `- **Audit Hash-Chain Status**: ${snap.auditChain.valid ? "VERIFIED INTACT" : "TAMPER DETECTED"} (${snap.auditChain.totalEntries} entries, head \`${snap.auditChain.headHash.slice(0, 16)}...\`)`,
      `- **Encryption at Rest**: ${snap.encryption.algorithm} with per-startup ${snap.encryption.kdf} DEKs + AAD (\`startupId|recordId\`) — key source: \`${snap.encryption.source}\``,
      `- **Encrypted Sensitive Fields**: ${snap.encryption.encryptedReviewNotes}/${snap.encryption.totalReviewNotes} draft review notes · ${snap.encryption.encryptedInstrumentNotes}/${snap.encryption.totalInstrumentNotes} confidential instrument notes`,
      `- **Workspace Auth Posture**: ${snap.authPosture.passwordKdf}; ${snap.authPosture.mfaEnrolledUsers}/${snap.authPosture.usersCount} workspace accounts MFA-enrolled`,
      ``,
      `## Framework Technical Readiness Summary`,
      ...snap.frameworks.map((f) => `- **${f.name}** (${f.scope}): ${f.summary}`),
      ``,
      `## Company-by-company snapshot`,
      `| Company | CIN | Stage | Auth Cap Used | Drafts Reviewed | Active Links | FEMA Awareness |`,
      `| --- | --- | --- | ---: | ---: | ---: | --- |`,
      ...snap.startups.map(
        (s) =>
          `| ${s.name} | \`${s.cin}\` | ${s.stage} | ${s.authorisedHeadroomPct}%${s.needsSh7Attention ? " (Check SH-7)" : ""} | ${s.draftsHumanReviewed}/${s.draftsTotal} | ${s.activeLinks} | ${s.hasFemaDraftAwarenessFlag ? "Verify FC-GPR w/ CA/CS" : "Routine"} |`,
      ),
      ``,
      `---`,
      `_This report is a technical readiness summary, not legal advice. A qualified CA, CS or lawyer must review any statutory action or MCA/RBI filing._`,
    ];

    return new Response(`${lines.join("\n")}\n`, {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename="stakethread-governance-dpdp-pack.md"`,
      },
    });
  } catch (err) {
    return serverError(err, "Build compliance pack");
  }
}
