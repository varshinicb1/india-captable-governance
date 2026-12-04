/**
 * Where a request came from, for the audit trail: client IP, country, network (ASN) and whether the
 * connection looks like a VPN, proxy, Tor or a data-centre address.
 *
 * Pure: give it the request headers and, on Cloudflare, the request's `cf` object. No paid IP
 * reputation service is called. The verdict is a heuristic from the network owner (ASN), Cloudflare's
 * Tor country code and proxy headers, so it says "likely", never "certain". Residential VPNs and
 * small VPN providers can slip through; a corporate network on a cloud provider can be flagged.
 */

export type NetworkKind = "tor" | "vpn" | "relay" | "hosting" | "proxy" | "direct" | "unknown";

export interface NetworkInfo {
  ip: string;
  ipVersion: 4 | 6 | null;
  country: string | null;
  region: string | null;
  city: string | null;
  asn: number | null;
  asOrg: string | null;
  kind: NetworkKind;
  /** True when the address is likely a VPN, Tor, a privacy relay, a proxy or a data-centre server. */
  vpnSuspected: boolean;
  reasons: string[];
  userAgent: string;
}

/** The subset of Cloudflare's `request.cf` this module reads. */
export interface CfProps {
  asn?: number | string | null;
  asOrganization?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
}

/** Networks run by consumer VPN providers (or hosts used almost only for VPN exits). */
const VPN_ASNS = new Map<number, string>([
  [9009, "M247"],
  [60068, "Datacamp / CDN77"],
  [212238, "Datacamp"],
  [136787, "TEFINCOM (NordVPN)"],
  [147049, "PacketHub (NordVPN)"],
  [207137, "PacketHub"],
  [39351, "31173 Services (Mullvad)"],
  [42831, "UK Servers"],
  [46562, "Performive"],
  [62240, "Clouvider"],
  [206092, "IPXO"],
  [202425, "IP Volume"],
  [49981, "WorldStream"],
  [61317, "Digital Energy"],
]);

/** Privacy relays: the person is real, the address is the relay's (iCloud Private Relay, Cloudflare WARP). */
const RELAY_ASNS = new Map<number, string>([
  [36183, "Akamai (iCloud Private Relay)"],
  [13335, "Cloudflare WARP"],
]);

/** Cloud and data-centre networks. A person at home is rarely here; a VPN exit or a script often is. */
const HOSTING_ASNS = new Map<number, string>([
  [14061, "DigitalOcean"],
  [20473, "Vultr (Choopa)"],
  [16509, "Amazon AWS"],
  [14618, "Amazon AWS"],
  [15169, "Google"],
  [396982, "Google Cloud"],
  [8075, "Microsoft Azure"],
  [24940, "Hetzner"],
  [213230, "Hetzner Cloud"],
  [16276, "OVH"],
  [63949, "Akamai Linode"],
  [51167, "Contabo"],
  [31898, "Oracle Cloud"],
  [45102, "Alibaba Cloud"],
  [132203, "Tencent Cloud"],
  [30633, "Leaseweb"],
  [60781, "Leaseweb"],
  [28753, "Leaseweb"],
  [12876, "Scaleway"],
  [8100, "QuadraNet"],
  [53667, "FranTech"],
  [36352, "ColoCrossing"],
  [55286, "B2 Net"],
  [397423, "Tier.Net"],
]);

const VPN_WORDS = ["vpn", "proxy", "mullvad", "nordvpn", "surfshark", "expressvpn", "private internet access", "protonvpn", "proton ag", "packethub", "tefincom", "datacamp", "m247"];
const HOSTING_WORDS = ["hosting", "datacenter", "data center", "data centre", "server", "colocation", "vps", "cloud", "digitalocean", "vultr", "choopa", "linode", "hetzner", "ovh", "contabo", "leaseweb", "amazon", "google llc", "microsoft", "oracle", "alibaba", "tencent"];

const has = (text: string, words: string[]) => words.find((w) => text.includes(w)) ?? null;

function ipVersion(ip: string): 4 | 6 | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return 4;
  if (ip.includes(":")) return 6;
  return null;
}

function clean(v: string | null | undefined, max = 120): string | null {
  const s = (v ?? "").trim();
  return s ? s.slice(0, max) : null;
}

/** Reads the client IP the same way the rest of the app does: CF-Connecting-IP first (clients can forge X-Forwarded-For). */
export function clientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  ).slice(0, 64);
}

export function classifyNetwork(headers: Headers, cf?: CfProps | null): NetworkInfo {
  const ip = clientIp(headers);
  const asnRaw = cf?.asn ?? null;
  const asn = asnRaw === null || asnRaw === undefined || asnRaw === "" ? null : Number(asnRaw);
  const asOrg = clean(cf?.asOrganization);
  const country = clean(cf?.country ?? headers.get("cf-ipcountry"), 8);
  const reasons: string[] = [];
  let kind: NetworkKind = asn || asOrg ? "direct" : "unknown";

  const org = (asOrg ?? "").toLowerCase();
  if (country === "T1") {
    kind = "tor";
    reasons.push("Cloudflare marks this address as a Tor exit node");
  } else if (asn !== null && VPN_ASNS.has(asn)) {
    kind = "vpn";
    reasons.push(`Network AS${asn} (${VPN_ASNS.get(asn)}) is a known VPN provider`);
  } else if (has(org, VPN_WORDS)) {
    kind = "vpn";
    reasons.push(`Network owner "${asOrg}" looks like a VPN or proxy service`);
  } else if (asn !== null && RELAY_ASNS.has(asn)) {
    kind = "relay";
    reasons.push(`Network AS${asn} (${RELAY_ASNS.get(asn)}) is a privacy relay; the real address is hidden`);
  } else if (asn !== null && HOSTING_ASNS.has(asn)) {
    kind = "hosting";
    reasons.push(`Network AS${asn} (${HOSTING_ASNS.get(asn)}) is a cloud or data-centre network, often a VPN exit`);
  } else if (has(org, HOSTING_WORDS)) {
    kind = "hosting";
    reasons.push(`Network owner "${asOrg}" looks like a hosting or data-centre company`);
  }

  // Proxy headers: an X-Forwarded-For that disagrees with Cloudflare's view, or a Via header, means
  // something between the person and Cloudflare relayed the request.
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  const xffFirst = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const via = headers.get("via");
  if (cfIp && xffFirst && xffFirst !== cfIp) {
    reasons.push("The request carried a forwarded-for address that differs from the connecting address");
    if (kind === "direct" || kind === "unknown") kind = "proxy";
  }
  if (via && !/cloudflare/i.test(via)) {
    reasons.push("The request passed through a proxy (Via header)");
    if (kind === "direct" || kind === "unknown") kind = "proxy";
  }
  if (kind === "unknown") reasons.push("Network details not available (not served through Cloudflare)");

  return {
    ip,
    ipVersion: ipVersion(ip),
    country,
    region: clean(cf?.region, 80),
    city: clean(cf?.city, 80),
    asn: asn !== null && Number.isFinite(asn) ? asn : null,
    asOrg,
    kind,
    vpnSuspected: kind === "tor" || kind === "vpn" || kind === "relay" || kind === "hosting" || kind === "proxy",
    reasons,
    userAgent: (headers.get("user-agent") ?? "").slice(0, 300),
  };
}

export const NETWORK_KIND_LABELS: Record<NetworkKind, string> = {
  tor: "Tor",
  vpn: "VPN likely",
  relay: "Privacy relay",
  hosting: "Data centre (VPN likely)",
  proxy: "Proxy",
  direct: "No VPN detected",
  unknown: "Not checked",
};
