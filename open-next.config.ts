import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Plain Workers (free plan): no R2/KV incremental cache, so ISR data lives in memory per isolate.
export default defineCloudflareConfig({});
