import { classifyNetwork, type CfProps, type NetworkInfo } from "./network";

/**
 * Where the current request came from (IP, country, ASN, VPN verdict), read from the request scope that
 * Next.js keeps for route handlers, server components and server actions. Returns null outside a
 * request (scripts, seeds, cron jobs without headers, tests) so callers can carry on without it.
 *
 * `appendAuditEntry` uses this so every audit entry, including the older ones written without the
 * full `recordAudit` trail, carries the network the action came from.
 */
export async function currentRequestNetwork(): Promise<NetworkInfo | null> {
  let headers: Headers;
  try {
    const { headers: nextHeaders } = await import("next/headers");
    headers = new Headers(await nextHeaders());
  } catch {
    return null;
  }
  let cf: CfProps | null = null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    cf = (getCloudflareContext().cf as CfProps | undefined) ?? null;
  } catch {
    cf = null;
  }
  try {
    return classifyNetwork(headers, cf);
  } catch {
    return null;
  }
}
