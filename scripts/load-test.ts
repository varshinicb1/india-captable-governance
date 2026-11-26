const TARGET = process.env.LOAD_TEST_URL ?? "http://127.0.0.1:3012";
const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY ?? 12);
const TOTAL_REQUESTS = Number(process.env.LOAD_REQUESTS ?? 96);

const ENDPOINTS = [
  "/api/health/live",
  "/api/health/ready",
  "/api/startups",
  "/api/startups/kaveri-agritech",
  "/api/compliance/status",
  "/api/audit",
  "/api/metrics",
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx]! * 100) / 100;
}

async function main() {
  const latencies: number[] = [];
  const statuses = new Map<number, number>();
  let errors = 0;
  let nextIdx = 0;

  const startedAt = performance.now();

  const worker = async () => {
    while (true) {
      const i = nextIdx++;
      if (i >= TOTAL_REQUESTS) break;
      const route = ENDPOINTS[i % ENDPOINTS.length]!;
      const t0 = performance.now();
      try {
        const res = await fetch(`${TARGET}${route}`);
        await res.text();
        latencies.push(performance.now() - t0);
        statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
      } catch {
        errors++;
      }
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalMs = performance.now() - startedAt;
  latencies.sort((a, b) => a - b);

  const summary = {
    target: TARGET,
    concurrency: CONCURRENCY,
    totalRequests: TOTAL_REQUESTS,
    elapsedMs: Math.round(totalMs),
    rps: Math.round((TOTAL_REQUESTS / (totalMs / 1000)) * 10) / 10,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    errors,
    statuses: Object.fromEntries(statuses.entries()),
  };

  console.log(JSON.stringify(summary, null, 2));
  if (errors > 0 || (statuses.get(500) ?? 0) > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
