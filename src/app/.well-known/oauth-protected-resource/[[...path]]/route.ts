import { metadataJson, preflight, protectedResourceMetadata } from "@/lib/agent/http";

export const dynamic = "force-dynamic";

/** RFC 9728 metadata for the AI connector at /mcp (served at the root and at /mcp, as clients try both). */
export function GET(req: Request) {
  return metadataJson(protectedResourceMetadata(req));
}

export const OPTIONS = preflight;
