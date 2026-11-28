import type { IntegrationProvider } from "@shared/neura";
import { NOT_CONFIGURED_MESSAGE } from "@shared/neura";

export class IntegrationError extends Error {
  constructor(
    message: string,
    readonly provider: IntegrationProvider | "internal",
    readonly status: number | null,
    readonly retryable: boolean,
    readonly code:
      | "not_configured"
      | "not_connected"
      | "auth_expired"
      | "rate_limited"
      | "not_found"
      | "invalid_request"
      | "upstream"
      | "network"
      | "timeout" = "upstream"
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}

export { NOT_CONFIGURED_MESSAGE };

type RequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  form?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Treat this status as a successful, empty result (e.g. 404 on verify). */
  allowStatus?: number[];
};

export async function requestJson<T = any>(
  provider: IntegrationProvider,
  url: string,
  opts: RequestOptions = {}
): Promise<{ status: number; data: T }> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
  let body: BodyInit | undefined;
  if (opts.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(opts.form).toString();
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? "GET", headers, body, signal });
  } catch (error) {
    const err = error as Error;
    if (timeout.aborted) {
      throw new IntegrationError(`${provider} request timed out`, provider, null, true, "timeout");
    }
    if (opts.signal?.aborted) throw err;
    throw new IntegrationError(`${provider} is unreachable`, provider, null, true, "network");
  }

  if (opts.allowStatus?.includes(res.status)) {
    return { status: res.status, data: null as T };
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 500) };
    }
  }

  if (!res.ok) {
    const upstreamMsg =
      data?.error?.message ?? data?.message ?? data?.error_description ?? data?.error ?? res.statusText;
    const msg = `${provider} API error ${res.status}: ${String(upstreamMsg).slice(0, 200)}`;
    if (res.status === 401) {
      throw new IntegrationError(
        `${provider} authorization expired or was revoked. Reconnect it in Connected Apps.`,
        provider,
        401,
        false,
        "auth_expired"
      );
    }
    if (res.status === 429) throw new IntegrationError(msg, provider, 429, true, "rate_limited");
    if (res.status === 404) throw new IntegrationError(msg, provider, 404, false, "not_found");
    if (res.status >= 500) throw new IntegrationError(msg, provider, res.status, true, "upstream");
    throw new IntegrationError(msg, provider, res.status, false, "invalid_request");
  }
  return { status: res.status, data: data as T };
}
