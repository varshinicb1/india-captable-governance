/**
 * Cloudflare Worker build only: stands in for the database drivers the Worker never uses.
 * On Workers, src/db/index.ts always takes the Neon HTTP path; node-postgres, PGlite and the
 * migrators run in Node (local dev, `npm run cf:migrate`). Aliasing them here keeps their code
 * out of the Worker bundle. See next.config.ts.
 */
function unavailable(): never {
  throw new Error("This database driver is not part of the Cloudflare Worker build.");
}
export const drizzle = unavailable;
export const migrate = unavailable;
export class Pool {
  constructor() {
    unavailable();
  }
}
const stub = { Pool };
export default stub;
