import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { authenticateAgent } from "@/lib/agent/auth";
import { agentBase, CORS, preflight, unauthorized } from "@/lib/agent/http";
import { handleRpc } from "@/lib/agent/mcp";

export const dynamic = "force-dynamic";

/**
 * The AI connector: a remote MCP server for Claude, ChatGPT and other assistants.
 * Add https://stakethread.mldynamic.com/mcp as a custom connector; the assistant signs in with OAuth.
 * Organisation API keys (Authorization: Bearer stk_live_…) also work, for Claude Code and scripts.
 */
export async function POST(req: Request) {
  try {
    const auth = await authenticateAgent(req);
    if (!auth.ok) {
      if (auth.status === 429) return NextResponse.json({ error: auth.error, code: auth.code }, { status: 429, headers: { ...CORS, "retry-after": "600" } });
      return unauthorized(req, auth.error, auth.code, auth.status);
    }
    const text = await req.text();
    if (text.length > 256_000) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, { status: 413, headers: CORS });
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
    }
    if (Array.isArray(msg)) {
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batches are not supported" } }, { status: 400, headers: CORS });
    }
    const out = await handleRpc(msg as Parameters<typeof handleRpc>[0], auth.ctx, {
      base: agentBase(req),
      versionHeader: req.headers.get("mcp-protocol-version"),
      methodHeader: req.headers.get("mcp-method"),
    });
    if (out.body === null) return new NextResponse(null, { status: out.status, headers: CORS });
    return NextResponse.json(out.body, { status: out.status, headers: { ...CORS, "cache-control": "no-store" } });
  } catch (err) {
    const res = serverError(err, "MCP");
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
    return res;
  }
}

/** No server-to-client stream: this server is stateless and answers every request in its own response. */
export function GET() {
  return new NextResponse("Use POST. Stakethread's MCP server answers each request directly and has no event stream.", {
    status: 405,
    headers: { ...CORS, allow: "POST, OPTIONS" },
  });
}

export const DELETE = GET;
export const OPTIONS = preflight;
