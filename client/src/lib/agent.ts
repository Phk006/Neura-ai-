import type { AgentEvent } from "@shared/neura";
import { getAccessToken } from "./auth";

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  if (!token) throw new Error("Your session has expired. Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

async function errorFrom(res: Response) {
  const body = await res.json().catch(() => null);
  return new Error(body?.error ?? `Request failed (${res.status})`);
}

/** POST to an SSE endpoint and dispatch each event as it arrives. */
export async function streamAgent(path: string, body: unknown, onEvent: (e: AgentEvent) => void, signal?: AbortSignal) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw await errorFrom(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      for (const line of chunk.split("\n")) {
        if (!line.startsWith("data:")) continue;
        try {
          onEvent(JSON.parse(line.slice(5).trim()) as AgentEvent);
        } catch {
          /* ignore malformed frame */
        }
      }
    }
  }
}

export async function cancelAgentTask(taskId: string) {
  const res = await fetch("/api/agent/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ taskId }),
  });
  if (!res.ok) throw await errorFrom(res);
}

export type UploadedFile = { id: string; filename: string; status: "ready" | "failed"; text_length: number; error: string | null };

export const ACCEPTED_FILES = ".pdf,.txt,.docx,.csv";
export const MAX_UPLOAD = 10 * 1024 * 1024;

export async function uploadFile(file: File): Promise<UploadedFile> {
  if (file.size > MAX_UPLOAD) throw new Error("Files must be 10 MB or smaller.");
  if (!/\.(pdf|txt|docx|csv)$/i.test(file.name)) throw new Error("Upload PDF, TXT, DOCX or CSV files.");
  const res = await fetch(`/api/files/upload?name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", ...(await authHeaders()) },
    body: file,
  });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()).file;
}
