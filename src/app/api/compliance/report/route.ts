import { NextResponse } from "next/server";
import { getDataScope } from "@/lib/access/accounts";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getComplianceSnapshot } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const url = new URL(req.url);
    const format = url.searchParams.get("format") === "json" ? "json" : "markdown";
    const snap = await getComplianceSnapshot(await getDataScope(g.ctx.user.id, "compliance:read"));

    if (format === "json") {
      return new NextResponse(JSON.stringify(snap, null, 2), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="sutraledger-governance-dpdp-pack.json"`,
        },
      });
    }

    const lines: string[] = [
      `# SutraLedger — Governance, Secretarial & DPDP Readiness Pack`,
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
      `## Client-by-Client Synthetic Governance Snapshot`,
      `| Startup | Synthetic CIN | Stage | Auth Cap Used | Drafts Reviewed | Active Links | FEMA Awareness |`,
      `| --- | --- | --- | ---: | ---: | ---: | --- |`,
      ...snap.startups.map(
        (s) =>
          `| ${s.name} | \`${s.cin}\` | ${s.stage} | ${s.authorisedHeadroomPct}%${s.needsSh7Attention ? " (Check SH-7)" : ""} | ${s.draftsHumanReviewed}/${s.draftsTotal} | ${s.activeLinks} | ${s.hasFemaDraftAwarenessFlag ? "Verify FC-GPR w/ CA/CS" : "Routine"} |`,
      ),
      ``,
      `---`,
      `_All client data in this demo workspace is synthetic. Qualified CA/CS/legal human review is mandatory prior to any statutory action or MCA/RBI filing._`,
    ];

    return new Response(`${lines.join("\n")}\n`, {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename="sutraledger-governance-dpdp-pack.md"`,
      },
    });
  } catch (err) {
    return serverError(err, "Build compliance pack");
  }
}
