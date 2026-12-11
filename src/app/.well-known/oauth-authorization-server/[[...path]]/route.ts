import { authorizationServerMetadata, metadataJson, preflight } from "@/lib/agent/http";

export const dynamic = "force-dynamic";

/** RFC 8414 authorisation server metadata for the AI connector. */
export function GET(req: Request) {
  return metadataJson(authorizationServerMetadata(req));
}

export const OPTIONS = preflight;
