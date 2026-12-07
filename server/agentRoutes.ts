import express, { type Express, type Request, type Response } from "express";
import { z } from "zod";
import type { AgentEvent } from "@shared/neura";
import { cancelTask, recoverAgent, resumeAgent, runAgent } from "./ai/engine";
import { FileValidationError, MAX_FILE_BYTES, storeUpload } from "./files";
import { getRequestId, log } from "./lib/logger";
import { logActivity } from "./repos";
import { agentLimiter, apiLimiter } from "./security/rateLimit";
import { authenticate, type AuthContext } from "./supabase";

async function requireAuth(req: Request, res: Response): Promise<AuthContext | null> {
  const auth = await authenticate(req.headers.authorization).catch(() => null);
  if (!auth) {
    res.status(401).json({ error: "Please sign in." });
    return null;
  }
  return auth;
}

function limited(res: Response, limiter: typeof agentLimiter, key: string) {
  const { allowed, retryAfterMs } = limiter.check(key);
  if (allowed) return false;
  res.setHeader("Retry-After", Math.ceil(retryAfterMs / 1000).toString());
  res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
  return true;
}

function openStream(req: Request, res: Response) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  let closed = false;
  // The request can close normally after its body is read. Only the response
  // close means the SSE client went away; the worker must keep running.
  res.on("close", () => (closed = true));
  const ping = setInterval(() => !closed && res.write(": ping\n\n"), 15_000);
  const emit = (event: AgentEvent) => {
    if (!closed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const end = () => {
    clearInterval(ping);
    if (!closed) res.end();
  };
  return { emit, end };
}

const timezone = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9_+\-/]+$/)
  .default("UTC");

const runBody = z.object({
  message: z.string().trim().min(1).max(8000),
  conversationId: z.string().uuid().nullish(),
  fileIds: z.array(z.string().uuid()).max(5).optional(),
  timezone,
  voice: z.boolean().default(false),
});

const resumeBody = z.object({
  taskId: z.string().uuid(),
  decisions: z.array(z.object({ stepId: z.string().uuid(), approve: z.boolean() })).min(1).max(20),
});

const recoverBody = z.object({ taskId: z.string().uuid() });

export function registerAgentRoutes(app: Express) {
  const json = express.json({ limit: "64kb" });

  app.post("/api/agent/run", json, async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth || limited(res, agentLimiter, `agent:${auth.user.id}`)) return;
    const parsed = runBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid request.", issues: parsed.error.issues.slice(0, 5) });

    const stream = openStream(req, res);
    // The task keeps running if the browser disconnects; it is persisted and bounded by max steps.
    const ctrl = new AbortController();
    try {
      await runAgent({ db: auth, ...parsed.data, emit: stream.emit, signal: ctrl.signal, requestId: getRequestId(req) });
    } catch (error) {
      log("error", "agent_run_failed", { requestId: getRequestId(req), message: (error as Error).message });
      stream.emit({ type: "error", message: (error as Error).message.slice(0, 300) || "The assistant failed to respond." });
    } finally {
      stream.end();
    }
  });

  app.post("/api/agent/resume", json, async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth || limited(res, agentLimiter, `agent:${auth.user.id}`)) return;
    const parsed = resumeBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid request." });

    const stream = openStream(req, res);
    try {
      await resumeAgent({ db: auth, ...parsed.data, emit: stream.emit, signal: new AbortController().signal, requestId: getRequestId(req) });
    } catch (error) {
      stream.emit({ type: "error", message: (error as Error).message.slice(0, 300), taskId: parsed.data.taskId });
    } finally {
      stream.end();
    }
  });

  app.post("/api/agent/recover", json, async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth || limited(res, agentLimiter, `agent:${auth.user.id}`)) return;
    const parsed = recoverBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid request." });

    const stream = openStream(req, res);
    try {
      await recoverAgent({ db: auth, ...parsed.data, emit: stream.emit, signal: new AbortController().signal, requestId: getRequestId(req) });
    } catch (error) {
      stream.emit({ type: "error", message: (error as Error).message.slice(0, 300), taskId: parsed.data.taskId });
    } finally {
      stream.end();
    }
  });

  app.post("/api/agent/cancel", json, async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const id = z.string().uuid().safeParse(req.body?.taskId);
    if (!id.success) return void res.status(400).json({ error: "Invalid task id." });
    const cancelled = await cancelTask(auth, id.data);
    res.json({ cancelled });
  });

  app.post(
    "/api/files/upload",
    express.raw({ type: "application/octet-stream", limit: MAX_FILE_BYTES + 1024 }),
    async (req, res) => {
      const auth = await requireAuth(req, res);
      if (!auth || limited(res, apiLimiter, `upload:${auth.user.id}`)) return;
      const name = String(req.query.name ?? "").slice(0, 255);
      if (!name) return void res.status(400).json({ error: "Missing file name." });
      if (!Buffer.isBuffer(req.body)) return void res.status(400).json({ error: "Send the file as application/octet-stream." });
      try {
        const file = await storeUpload(auth, name, req.body);
        await logActivity(auth, {
          type: "file_uploaded",
          summary: `Uploaded ${file.filename}${file.status === "ready" ? "" : " (no text extracted)"}`,
          requestId: getRequestId(req),
          level: file.status === "ready" ? "info" : "warn",
        });
        res.json({ file });
      } catch (error) {
        if (error instanceof FileValidationError) return void res.status(400).json({ error: error.message });
        log("error", "upload_failed", { requestId: getRequestId(req), message: (error as Error).message });
        res.status(500).json({ error: "Upload failed. Please try again." });
      }
    }
  );

  // Body-size errors from the raw parser.
  app.use("/api/files", (err: any, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err?.type === "entity.too.large") return void res.status(413).json({ error: "Files must be 10 MB or smaller." });
    next(err);
  });
}
