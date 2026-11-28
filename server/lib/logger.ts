import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";

type Level = "debug" | "info" | "warn" | "error";

const REDACT_KEYS = /token|secret|password|authorization|cookie|apikey|api_key|content|body|text/i;

/** Remove values that could carry secrets or user content before logging. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null || depth > 4) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map(v => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 300) return `${value.slice(0, 300)}…`;
  return value;
}

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(redact(fields) as Record<string, unknown>),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

const REQUEST_IDS = new WeakMap<Request, string>();

export function getRequestId(req: Request): string | undefined {
  return REQUEST_IDS.get(req);
}

/** Attach a request id, echo it to the client, and log latency for API calls. */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const requestId = randomUUID().slice(0, 18);
  REQUEST_IDS.set(req, requestId);
  res.setHeader("X-Request-Id", requestId);
  if (!req.path.startsWith("/api/")) return next();
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    log(res.statusCode >= 500 ? "error" : "info", "http", {
      requestId,
      method: req.method,
      path: req.path.slice(0, 120),
      status: res.statusCode,
      ms: Math.round(ms),
    });
  });
  next();
}
