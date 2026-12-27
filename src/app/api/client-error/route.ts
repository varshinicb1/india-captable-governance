import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

/**
 * Browser error reports (free error monitoring). Logged to the Worker logs, which Cloudflare
 * keeps on the free plan. Public so sign-in page errors are seen too; the proxy rate-limits it.
 */
export async function POST(req: Request) {
  const text = await req.text().catch(() => "");
  if (text.length > 4096) return new NextResponse(null, { status: 413 });
  let body: Record<string, unknown> = {};
  try {
    body = (JSON.parse(text) ?? {}) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  logger.error("client_error", {
    kind: clip(body.kind, 40),
    message: clip(body.message, 300),
    stack: clip(body.stack, 1200),
    digest: clip(body.digest, 64),
    path: clip(body.path, 200),
    release: clip(body.release, 40),
    ua: req.headers.get("user-agent")?.slice(0, 160),
  });
  return new NextResponse(null, { status: 204 });
}
