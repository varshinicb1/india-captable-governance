// Cloudflare Workers build only: PGlite (embedded Postgres, several MB of WASM) is swapped for
// this stub to keep the Worker under the free plan's size limit. Workers always use DATABASE_URL.
export class PGlite {
  waitReady: Promise<void>;
  constructor() {
    throw new Error("PGlite is not available on Cloudflare Workers; set DATABASE_URL.");
  }
}

// drizzle-orm/pglite reads these type OIDs when it builds its parsers.
export const types = {
  TIMESTAMP: 1114,
  TIMESTAMPTZ: 1184,
  INTERVAL: 1186,
  DATE: 1082,
} as const;
