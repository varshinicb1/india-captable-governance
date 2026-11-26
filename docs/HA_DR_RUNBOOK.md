# High Availability & Disaster Recovery Runbook — SutraLedger

## 1. Architecture & Redundancy Targets
- **Compute Tier**: Stateless Next.js 16 standalone Node.js pods (`deploy/k8s/deployment.yaml`), minimum 3 replicas spread across availability zones (`topologySpreadConstraints` + `podAntiAffinity`), HPA scaling up to 15 replicas, `PodDisruptionBudget` maintaining `minAvailable: 2`.
- **Database Tier**: PostgreSQL 16 primary + synchronous/asynchronous read-replica behind PgBouncer (`deploy/k8s/pgbouncer.yaml`, transaction pooling).
- **Application Failover**:
  - Read queries route through `withReadFailover()` (`src/db/index.ts`), protected by a 3-state circuit breaker (`db-read-replica`, threshold 3 failures, 30s cooldown). If the replica degrades or times out, traffic fails over automatically to the primary database and increments `sutraledger_db_replica_fallbacks_total`.
  - Optional LLM draft-polish adapters (`openai`, `anthropic`, `gemini`) run behind per-provider 3-state circuit breakers (`src/lib/ai.ts`) and fail fast to deterministic local templates so secretarial drafting remains 100% available during external AI outages.

## 2. Health Probes & Prometheus Observability
| Endpoint | Purpose | Success Criteria |
| --- | --- | --- |
| `GET /api/health/live` | Kubernetes liveness probe | HTTP `200`, process responsive |
| `GET /api/health/ready` | Kubernetes readiness probe | HTTP `200`, primary DB `SELECT 1` succeeds, returns latency + circuit breaker & audit chain telemetry |
| `GET /api/metrics` | Prometheus scraper | HTTP `200` (`text/plain; version=0.0.4`) emitting request counts, security blocks, DB latency, replica fallbacks, circuit states, SSE connections, and RSS memory |

## 3. Incident Response Procedures

### A. Read-Replica Degradation
1. Confirm `sutraledger_circuit_breaker_state{name="db-read-replica"} == 2` (OPEN) in `/api/metrics` or `/api/health/ready`.
2. Application automatically serves reads from primary DB; verify primary CPU & PgBouncer pool saturation.
3. Restore replica replication lag; circuit breaker automatically transitions `OPEN -> HALF_OPEN -> CLOSED` after cooldown once probe succeeds.

### B. Audit Chain Tamper Alert
1. If `/api/health/ready` or `/audit` reports `auditChain.valid === false`, treat as a **Sev-1 Integrity Incident**.
2. Inspect `brokenAtSeq` and `brokenEntryId` in `GET /api/audit`.
3. Snapshot database immediately for forensic investigation, rotate `ENCRYPTION_MASTER_KEY` and `SESSION_SECRET`, and trigger global session revocation for operator accounts.

### C. Backup, RPO & RTO Guidelines
- **RPO**: ≤ 5 minutes via continuous PostgreSQL WAL archiving (PITR) to encrypted object storage.
- **RTO**: ≤ 15 minutes via automated replica promotion + PgBouncer target reload + rolling pod readiness verification.
- **Key Escrow**: Store `ENCRYPTION_MASTER_KEY` in a dedicated KMS/Vault separate from database backups so encrypted draft review notes and TOTP secrets remain protected even if a backup snapshot is exposed.
