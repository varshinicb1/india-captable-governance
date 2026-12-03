import { listCircuitSnapshots } from "./circuit-breaker";

interface MetricsState {
  startedAtMs: number;
  httpRequests: Map<string, number>;
  securityBlocks: Map<string, number>;
  auditAppends: number;
  sseConnections: number;
  sseEventsSent: number;
  dbReplicaFallbacks: number;
}

const g = globalThis as unknown as { __promMetrics?: MetricsState };
const state: MetricsState = (g.__promMetrics ??= {
  startedAtMs: Date.now(),
  httpRequests: new Map(),
  securityBlocks: new Map(),
  auditAppends: 0,
  sseConnections: 0,
  sseEventsSent: 0,
  dbReplicaFallbacks: 0,
});

export const metrics = {
  incHttp(route: string, status: number) {
    const k = `${route}|${status}`;
    state.httpRequests.set(k, (state.httpRequests.get(k) ?? 0) + 1);
  },
  incSecurityBlock(reason: string) {
    state.securityBlocks.set(reason, (state.securityBlocks.get(reason) ?? 0) + 1);
  },
  incAuditAppend() {
    state.auditAppends++;
  },
  incSseConn(delta: 1 | -1) {
    state.sseConnections = Math.max(0, state.sseConnections + delta);
  },
  incSseEvent() {
    state.sseEventsSent++;
  },
  incDbReplicaFallback() {
    state.dbReplicaFallbacks++;
  },
  renderPrometheus(extra: { auditChainLength?: number; startupsCount?: number; dbPrimaryLatencyMs?: number } = {}): string {
    const lines: string[] = [];
    const uptimeSec = Math.floor((Date.now() - state.startedAtMs) / 1000);
    lines.push("# HELP stakethread_uptime_seconds Process uptime in seconds");
    lines.push("# TYPE stakethread_uptime_seconds gauge");
    lines.push(`stakethread_uptime_seconds ${uptimeSec}`);

    lines.push("# HELP stakethread_http_requests_total Total HTTP API requests handled");
    lines.push("# TYPE stakethread_http_requests_total counter");
    if (state.httpRequests.size === 0) {
      lines.push(`stakethread_http_requests_total{route="/api/metrics",status="200"} 1`);
    } else {
      for (const [k, count] of state.httpRequests.entries()) {
        const [route, status] = k.split("|");
        lines.push(`stakethread_http_requests_total{route="${route}",status="${status}"} ${count}`);
      }
    }

    lines.push("# HELP stakethread_security_blocks_total Blocked requests by defense-in-depth control");
    lines.push("# TYPE stakethread_security_blocks_total counter");
    for (const [reason, count] of state.securityBlocks.entries()) {
      lines.push(`stakethread_security_blocks_total{reason="${reason}"} ${count}`);
    }

    lines.push("# HELP stakethread_audit_entries_appended_total Audit chain entries appended since boot");
    lines.push("# TYPE stakethread_audit_entries_appended_total counter");
    lines.push(`stakethread_audit_entries_appended_total ${state.auditAppends}`);

    lines.push("# HELP stakethread_sse_active_connections Active real-time SSE streams");
    lines.push("# TYPE stakethread_sse_active_connections gauge");
    lines.push(`stakethread_sse_active_connections ${state.sseConnections}`);

    lines.push("# HELP stakethread_sse_events_sent_total Real-time SSE governance events published");
    lines.push("# TYPE stakethread_sse_events_sent_total counter");
    lines.push(`stakethread_sse_events_sent_total ${state.sseEventsSent}`);

    lines.push("# HELP stakethread_db_replica_fallbacks_total Read-replica failovers to primary");
    lines.push("# TYPE stakethread_db_replica_fallbacks_total counter");
    lines.push(`stakethread_db_replica_fallbacks_total ${state.dbReplicaFallbacks}`);

    if (extra.auditChainLength !== undefined) {
      lines.push("# HELP stakethread_audit_chain_length Total entries in SHA-256 corporate audit ledger");
      lines.push("# TYPE stakethread_audit_chain_length gauge");
      lines.push(`stakethread_audit_chain_length ${extra.auditChainLength}`);
    }
    if (extra.startupsCount !== undefined) {
      lines.push("# HELP stakethread_managed_startups Companies under management");
      lines.push("# TYPE stakethread_managed_startups gauge");
      lines.push(`stakethread_managed_startups ${extra.startupsCount}`);
    }
    if (extra.dbPrimaryLatencyMs !== undefined) {
      lines.push("# HELP stakethread_db_primary_latency_ms Last primary DB health probe latency in ms");
      lines.push("# TYPE stakethread_db_primary_latency_ms gauge");
      lines.push(`stakethread_db_primary_latency_ms ${extra.dbPrimaryLatencyMs}`);
    }

    lines.push("# HELP stakethread_circuit_breaker_state Circuit breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN)");
    lines.push("# TYPE stakethread_circuit_breaker_state gauge");
    for (const cb of listCircuitSnapshots()) {
      const code = cb.state === "CLOSED" ? 0 : cb.state === "HALF_OPEN" ? 1 : 2;
      lines.push(`stakethread_circuit_breaker_state{name="${cb.name}"} ${code}`);
    }

    const mem = process.memoryUsage();
    lines.push("# HELP stakethread_process_resident_memory_bytes Resident set size in bytes");
    lines.push("# TYPE stakethread_process_resident_memory_bytes gauge");
    lines.push(`stakethread_process_resident_memory_bytes ${mem.rss}`);

    return `${lines.join("\n")}\n`;
  },
};
