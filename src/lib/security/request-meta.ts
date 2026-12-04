/**
 * Who is on the other end of a request, for audit entries on sensitive views and generated documents:
 * IP address, country, network (ASN and its owner) and a hint when that network is a VPN or hosting provider.
 *
 * Shared helper: any feature that logs a sensitive view or a generated document can call `requestMeta`
 * and put the result in the audit entry's metadata.
 */
export interface RequestMeta {
  ip: string;
  userAgent: string;
  country: string | null;
  asn: number | null;
  network: string | null;
  /** True when the network belongs to a VPN or hosting provider, false when it looks residential/business, null when unknown. */
  vpnOrHosting: boolean | null;
}

// Networks that VPNs and proxies run on. A match is a hint, not proof: people also browse from office VPNs.
const VPN_OR_HOSTING =
  /\b(vpn|proxy|nord|mullvad|proton|surfshark|expressvpn|private internet access|hide\.?me|windscribe|cyberghost|ipvanish|tunnelbear|m247|datacamp|packethub|amazon|aws|google cloud|microsoft azure|digitalocean|linode|akamai connected cloud|vultr|choopa|ovh|hetzner|leaseweb|contabo|scaleway|oracle cloud|alibaba cloud|tencent cloud|hostinger|cloudflare warp)\b/i;

export function looksLikeVpnOrHosting(network: string | null | undefined): boolean | null {
  if (!network) return null;
  return VPN_OR_HOSTING.test(network);
}

type HeaderLike = { get(name: string): string | null };
type HeaderSource = Request | HeaderLike;

function headersOf(src: HeaderSource): HeaderLike {
  return "headers" in src && typeof (src as Request).headers?.get === "function" ? (src as Request).headers : (src as HeaderLike);
}

/** Reads Cloudflare's per-request network info when running on Workers; nothing elsewhere. */
async function cloudflareNetwork(): Promise<{ asn: number | null; network: string | null; country: string | null }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const cf = getCloudflareContext().cf as { asn?: number; asOrganization?: string; country?: string } | undefined;
    return { asn: cf?.asn ?? null, network: cf?.asOrganization ?? null, country: cf?.country ?? null };
  } catch {
    return { asn: null, network: null, country: null };
  }
}

export async function requestMeta(src: HeaderSource): Promise<RequestMeta> {
  const h = headersOf(src);
  const ip = (h.get("cf-connecting-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown").slice(0, 64);
  const cf = await cloudflareNetwork();
  return {
    ip,
    userAgent: (h.get("user-agent") ?? "").slice(0, 300),
    country: cf.country ?? h.get("cf-ipcountry") ?? null,
    asn: cf.asn,
    network: cf.network,
    vpnOrHosting: looksLikeVpnOrHosting(cf.network),
  };
}
