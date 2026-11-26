export type LogLevel = "debug" | "info" | "warn" | "error";

const REDACT_KEYS = new Set([
  "password",
  "passwordHash",
  "secret",
  "mfaSecret",
  "mfaSecretEnc",
  "token",
  "authorization",
  "cookie",
  "apiKey",
  "masterKey",
  "reviewNotes",
]);

function sanitize(obj: unknown, depth = 0): unknown {
  if (depth > 4 || obj === null || obj === undefined) return obj;
  if (typeof obj === "string") return obj.length > 500 ? `${obj.slice(0, 500)}…` : obj;
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.slice(0, 20).map((item) => sanitize(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (REDACT_KEYS.has(k) || /secret|password|token|key/i.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = sanitize(v, depth + 1);
    }
  }
  return out;
}

export function log(level: LogLevel, msg: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === "test" && level !== "error") return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: "india-captable-governance",
    msg,
    ...(sanitize(fields) as Record<string, unknown>),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>) => log("debug", msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => log("info", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => log("warn", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => log("error", msg, fields),
};
