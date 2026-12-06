import { NETWORK_KIND_LABELS, type NetworkInfo } from "./network";
import { readTrail } from "./trail";

/** Display fields for one audit entry: who, for which account, from where. Safe for the client. */
export interface AuditWhere {
  category: string | null;
  actorEmail: string | null;
  actorOrg: string | null;
  ip: string | null;
  country: string | null;
  network: string | null;
  networkLabel: string | null;
  vpnSuspected: boolean;
  vpnReasons: string[];
  documentSha256: string | null;
}

export function auditWhereFields(metadata: Record<string, unknown> | null | undefined): AuditWhere {
  const t = readTrail(metadata);
  if (!t) {
    // Older-style entries carry only the network block (added by appendAuditEntry), not the full trail.
    const n = metadata?.network as NetworkInfo | undefined;
    if (n && typeof n === "object" && typeof n.ip === "string") {
      return {
        category: null,
        actorEmail: null,
        actorOrg: null,
        ip: n.ip,
        country: n.country ?? null,
        network: n.asOrg ? `AS${n.asn ?? "?"} · ${n.asOrg}` : null,
        networkLabel: NETWORK_KIND_LABELS[n.kind] ?? null,
        vpnSuspected: Boolean(n.vpnSuspected),
        vpnReasons: Array.isArray(n.reasons) ? n.reasons : [],
        documentSha256: null,
      };
    }
    return { category: null, actorEmail: null, actorOrg: null, ip: null, country: null, network: null, networkLabel: null, vpnSuspected: false, vpnReasons: [], documentSha256: null };
  }
  return {
    category: t.category,
    actorEmail: t.actor.email,
    actorOrg: t.account.actorFirmName ?? null,
    ip: t.network.ip,
    country: t.network.country,
    network: t.network.asOrg ? `AS${t.network.asn ?? "?"} · ${t.network.asOrg}` : null,
    networkLabel: NETWORK_KIND_LABELS[t.network.kind],
    vpnSuspected: t.network.vpnSuspected,
    vpnReasons: t.network.reasons,
    documentSha256: t.document?.sha256 ?? null,
  };
}
