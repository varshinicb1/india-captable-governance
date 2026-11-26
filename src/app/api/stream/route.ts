import { subscribeGovernanceEvents, type GovernanceEvent } from "@/lib/realtime/bus";
import { metrics } from "@/lib/resilience/metrics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      metrics.incSseConn(1);
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream already closed
        }
      };

      const welcome: GovernanceEvent = {
        id: `conn-${Date.now()}`,
        type: "connected",
        summary: "Connected to SutraLedger live governance stream",
        actor: "system",
        ts: new Date().toISOString(),
      };
      send("governance", welcome);

      const unsub = subscribeGovernanceEvents((evt) => send("governance", evt));
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
        } catch {
          // Ignore closed stream
        }
      }, 20_000);

      cleanup = () => {
        unsub();
        clearInterval(heartbeat);
        metrics.incSseConn(-1);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", () => {
        cleanup?.();
        cleanup = null;
      });
    },
    cancel() {
      cleanup?.();
      cleanup = null;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
