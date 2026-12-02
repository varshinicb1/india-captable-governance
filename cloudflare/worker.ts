import { Container, getContainer } from "@cloudflare/containers";
import { isAllowedMethod, isScannerPath } from "./edge-filter";

export interface Env {
  APP_CONTAINER: DurableObjectNamespace<CapTableContainer>;
  ENCRYPTION_MASTER_KEY?: string;
  SESSION_SECRET?: string;
  DATABASE_URL?: string;
  DATABASE_READ_REPLICA_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APP_BASE_URL?: string;
  AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

export class CapTableContainer extends Container<Env> {
  defaultPort = 3000;
  // Sleep after 5 minutes with no requests. While asleep the container costs
  // nothing; the next request starts it again (a few seconds of cold start).
  sleepAfter = "5m";
  pingEndpoint = "/api/health/live";

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const hasExternalService = Boolean(
      env.DATABASE_URL ||
        env.DATABASE_READ_REPLICA_URL ||
        env.GOOGLE_CLIENT_ID ||
        env.OPENAI_API_KEY ||
        env.ANTHROPIC_API_KEY ||
        env.GEMINI_API_KEY,
    );
    this.enableInternet = hasExternalService;
    this.envVars = {
      NODE_ENV: "production",
      PORT: "3000",
      HOSTNAME: "0.0.0.0",
      FORCE_SECURE_COOKIES: "true",
      ...(env.ENCRYPTION_MASTER_KEY
        ? { ENCRYPTION_MASTER_KEY: env.ENCRYPTION_MASTER_KEY }
        : {}),
      ...(env.SESSION_SECRET ? { SESSION_SECRET: env.SESSION_SECRET } : {}),
      ...(env.DATABASE_URL ? { DATABASE_URL: env.DATABASE_URL } : {}),
      ...(env.DATABASE_READ_REPLICA_URL
        ? { DATABASE_READ_REPLICA_URL: env.DATABASE_READ_REPLICA_URL }
        : {}),
      ...(env.GOOGLE_CLIENT_ID ? { GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID } : {}),
      ...(env.GOOGLE_CLIENT_SECRET ? { GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET } : {}),
      ...(env.APP_BASE_URL ? { APP_BASE_URL: env.APP_BASE_URL } : {}),
      ...(env.AI_PROVIDER ? { AI_PROVIDER: env.AI_PROVIDER } : {}),
      ...(env.OPENAI_API_KEY ? { OPENAI_API_KEY: env.OPENAI_API_KEY } : {}),
      ...(env.ANTHROPIC_API_KEY ? { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY } : {}),
      ...(env.GEMINI_API_KEY ? { GEMINI_API_KEY: env.GEMINI_API_KEY } : {}),
    };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incomingUrl = new URL(request.url);

    if (!isAllowedMethod(request.method)) {
      return new Response(null, { status: 405 });
    }
    if (isScannerPath(incomingUrl.pathname)) {
      return new Response("Not found", {
        status: 404,
        headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
      });
    }

    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", incomingUrl.host);
    headers.set("x-forwarded-proto", "https");

    const forwardedRequest = new Request(request.url, {
      method: request.method,
      headers,
      body:
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : request.body,
      redirect: "manual",
    });

    const container = getContainer(env.APP_CONTAINER, "primary");
    return container.fetch(forwardedRequest);
  },
};
