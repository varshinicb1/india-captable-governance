// Entry point for the Cloudflare Worker: turns away scanner traffic, then hands the request
// to the OpenNext build of the Next.js app (`npm run cf:build` writes .open-next/worker.js).
// @ts-expect-error: generated at build time
import handler from "../.open-next/worker.js";
import { isAllowedMethod, isScannerPath } from "./edge-filter";

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (!isAllowedMethod(request.method)) {
      return new Response(null, { status: 405 });
    }
    if (isScannerPath(new URL(request.url).pathname)) {
      return new Response("Not found", {
        status: 404,
        headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
      });
    }
    return handler.fetch(request, env, ctx);
  },
};
