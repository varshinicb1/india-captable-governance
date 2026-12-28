/** The one piece of Cloudflare's runtime module this project uses. */
declare module "cloudflare:workers" {
  export class DurableObject {
    constructor(ctx: unknown, env: unknown);
  }
}
