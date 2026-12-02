import { EventEmitter } from "node:events";
import { metrics } from "@/lib/resilience/metrics";

export type GovernanceEventType =
  | "connected"
  | "instrument.created"
  | "instrument.updated"
  | "instrument.deleted"
  | "captable.imported"
  | "startup.created"
  | "register.updated"
  | "filing.updated"
  | "draft.created"
  | "draft.updated"
  | "draft.deleted"
  | "link.created"
  | "link.revoked"
  | "link.extended"
  | "link.deleted"
  | "audit.appended"
  | "compliance.erasure"
  | "auth.event";

/** Strictly sanitized real-time event payload — never carries raw tokens, passwords, or decrypted review notes. */
export interface GovernanceEvent {
  id: string;
  type: GovernanceEventType;
  startupSlug?: string;
  summary: string;
  actor: string;
  ts: string;
}

const g = globalThis as unknown as { __govEventBus?: EventEmitter; __govEventSeq?: number };
const emitter = (g.__govEventBus ??= (() => {
  const e = new EventEmitter();
  e.setMaxListeners(200);
  return e;
})());

export function publishGovernanceEvent(evt: Omit<GovernanceEvent, "id" | "ts">): GovernanceEvent {
  g.__govEventSeq = (g.__govEventSeq ?? 0) + 1;
  const full: GovernanceEvent = {
    id: `evt-${Date.now()}-${g.__govEventSeq}`,
    ts: new Date().toISOString(),
    type: evt.type,
    startupSlug: evt.startupSlug,
    summary: evt.summary.slice(0, 200),
    actor: evt.actor.slice(0, 80),
  };
  metrics.incSseEvent();
  emitter.emit("governance", full);
  return full;
}

export function subscribeGovernanceEvents(listener: (evt: GovernanceEvent) => void): () => void {
  emitter.on("governance", listener);
  return () => {
    emitter.off("governance", listener);
  };
}
