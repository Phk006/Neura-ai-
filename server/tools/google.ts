import { createHash } from "node:crypto";
import { z } from "zod";
import { IntegrationError } from "../integrations/http";
import { anyOutput, defineTool, providerRequest, type ToolContext } from "./registry";

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const CAL = "https://www.googleapis.com/calendar/v3";

const noNewlines = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const emailList = z.array(z.string().email()).min(1).max(20);

function header(headers: { name: string; value: string }[] | undefined, name: string) {
  return headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
}

function decodeB64Url(data: string) {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function extractBody(payload: any): string {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) return decodeB64Url(payload.body.data);
  for (const part of payload.parts ?? []) {
    const t = extractBody(part);
    if (t) return t;
  }
  if (payload.mimeType === "text/html" && payload.body?.data) {
    return decodeB64Url(payload.body.data).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  }
  return "";
}

/** RFC 2822 message, base64url encoded for the Gmail API. Header values are CR/LF-stripped. */
export function buildRawEmail(m: { to: string[]; cc?: string[]; subject: string; body: string; inReplyTo?: string | null }) {
  const subject = noNewlines(m.subject);
  const encodedSubject = /^[\x20-\x7e]*$/.test(subject) ? subject : `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
  const lines = [
    `To: ${m.to.map(noNewlines).join(", ")}`,
    ...(m.cc?.length ? [`Cc: ${m.cc.map(noNewlines).join(", ")}`] : []),
    `Subject: ${encodedSubject}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${noNewlines(m.inReplyTo)}`, `References: ${noNewlines(m.inReplyTo)}`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    m.body,
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

const composeInput = z.object({
  to: emailList,
  cc: z.array(z.string().email()).max(20).optional(),
  subject: z.string().min(1).max(250),
  body: z.string().min(1).max(20_000),
  thread_id: z.string().max(100).optional().describe("Gmail thread id when replying"),
  in_reply_to: z.string().max(500).optional().describe("Message-ID header of the email being replied to"),
});

async function verifyMessage(ctx: ToolContext, id: string) {
  const { data } = await providerRequest(ctx, "google", `${GMAIL}/messages/${encodeURIComponent(id)}?format=minimal`);
  return Boolean(data?.id);
}

export const gmailTools = [
  defineTool({
    name: "gmail_search",
    description: "Search the user's Gmail using Gmail search syntax (e.g. 'is:unread newer_than:2d', 'from:alice subject:invoice'). Returns sender, subject, date and snippet.",
    group: "gmail",
    provider: "google",
    permission: "low",
    external: true,
    input: z.object({ query: z.string().max(300).default(""), max_results: z.number().int().min(1).max(20).default(10) }),
    output: z.array(anyOutput),
    timeoutMs: 20_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Search Gmail: ${i.query || "(recent)"}`,
    handler: async (ctx, i) => {
      const q = new URLSearchParams({ maxResults: String(i.max_results) });
      if (i.query) q.set("q", i.query);
      const { data } = await providerRequest(ctx, "google", `${GMAIL}/messages?${q}`);
      const ids: string[] = (data?.messages ?? []).map((m: any) => m.id);
      const metas = await Promise.all(
        ids.map(id =>
          providerRequest(ctx, "google", `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`).then(r => r.data)
        )
      );
      const output = metas.map(m => ({
        id: m.id,
        thread_id: m.threadId,
        from: header(m.payload?.headers, "From"),
        subject: header(m.payload?.headers, "Subject"),
        date: header(m.payload?.headers, "Date"),
        snippet: m.snippet,
        unread: (m.labelIds ?? []).includes("UNREAD"),
      }));
      return { output, summary: `Found ${output.length} email(s)` };
    },
  }),
  defineTool({
    name: "gmail_read",
    description: "Read one Gmail message in full (headers and plain-text body).",
    group: "gmail",
    provider: "google",
    permission: "low",
    external: true,
    input: z.object({ message_id: z.string().min(1).max(100) }),
    output: anyOutput,
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Read email ${i.message_id}`,
    handler: async (ctx, i) => {
      const { data: m } = await providerRequest(ctx, "google", `${GMAIL}/messages/${encodeURIComponent(i.message_id)}?format=full`);
      const h = m.payload?.headers;
      const body = extractBody(m.payload);
      return {
        output: {
          id: m.id,
          thread_id: m.threadId,
          from: header(h, "From"),
          to: header(h, "To"),
          cc: header(h, "Cc"),
          subject: header(h, "Subject"),
          date: header(h, "Date"),
          message_id_header: header(h, "Message-ID"),
          body: body.length > 10_000 ? `${body.slice(0, 10_000)}… [truncated]` : body,
        },
        summary: `Read "${header(h, "Subject") ?? "(no subject)"}"`,
      };
    },
  }),
  defineTool({
    name: "gmail_create_draft",
    description: "Create a Gmail draft (not sent). Use for composing or replying when the user wants to review before sending.",
    group: "gmail",
    provider: "google",
    permission: "medium",
    external: true,
    input: composeInput,
    output: z.object({ draft_id: z.string(), message_id: z.string() }),
    timeoutMs: 20_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `Create Gmail draft to ${i.to.join(", ")}: "${i.subject}"`,
    handler: async (ctx, i) => {
      const raw = buildRawEmail({ to: i.to, cc: i.cc, subject: i.subject, body: i.body, inReplyTo: i.in_reply_to });
      const { data } = await providerRequest(ctx, "google", `${GMAIL}/drafts`, {
        method: "POST",
        body: { message: { raw, ...(i.thread_id ? { threadId: i.thread_id } : {}) } },
      });
      const check = await providerRequest(ctx, "google", `${GMAIL}/drafts/${encodeURIComponent(data.id)}?format=minimal`);
      return {
        output: { draft_id: data.id, message_id: data.message?.id },
        summary: `Draft created for ${i.to.join(", ")}`,
        verified: check.data?.id === data.id,
      };
    },
  }),
  defineTool({
    name: "gmail_send",
    description: "Send an email from the user's Gmail. Irreversible: always requires explicit user confirmation.",
    group: "gmail",
    provider: "google",
    permission: "high",
    external: true,
    input: composeInput,
    output: z.object({ message_id: z.string(), thread_id: z.string().optional() }),
    timeoutMs: 20_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `SEND email to ${i.to.join(", ")}${i.cc?.length ? ` (cc ${i.cc.join(", ")})` : ""}: "${i.subject}"`,
    handler: async (ctx, i) => {
      const raw = buildRawEmail({ to: i.to, cc: i.cc, subject: i.subject, body: i.body, inReplyTo: i.in_reply_to });
      const { data } = await providerRequest(ctx, "google", `${GMAIL}/messages/send`, {
        method: "POST",
        body: { raw, ...(i.thread_id ? { threadId: i.thread_id } : {}) },
      });
      return {
        output: { message_id: data.id, thread_id: data.threadId },
        summary: `Email sent to ${i.to.join(", ")}`,
        verified: await verifyMessage(ctx, data.id),
      };
    },
  }),
];

// ------------------------------------------------------------------ Calendar

const isoDateTime = z.string().max(40).describe("RFC 3339 date-time, e.g. 2026-12-01T09:00:00+05:30");
const eventFields = {
  summary: z.string().min(1).max(300),
  description: z.string().max(5000).optional(),
  location: z.string().max(500).optional(),
  start: isoDateTime,
  end: isoDateTime,
  time_zone: z.string().max(64).optional().describe("IANA time zone, e.g. Asia/Kolkata"),
  attendees: z.array(z.string().email()).max(50).optional(),
};

function eventBody(i: Partial<{ summary: string; description: string; location: string; start: string; end: string; time_zone: string; attendees: string[] }>) {
  const body: Record<string, unknown> = {};
  if (i.summary !== undefined) body.summary = i.summary;
  if (i.description !== undefined) body.description = i.description;
  if (i.location !== undefined) body.location = i.location;
  if (i.start) body.start = { dateTime: i.start, ...(i.time_zone ? { timeZone: i.time_zone } : {}) };
  if (i.end) body.end = { dateTime: i.end, ...(i.time_zone ? { timeZone: i.time_zone } : {}) };
  if (i.attendees) body.attendees = i.attendees.map(email => ({ email }));
  return body;
}

function slimEvent(e: any) {
  return {
    id: e.id,
    summary: e.summary,
    start: e.start?.dateTime ?? e.start?.date,
    end: e.end?.dateTime ?? e.end?.date,
    location: e.location,
    attendees: (e.attendees ?? []).map((a: any) => a.email).slice(0, 20),
    status: e.status,
    link: e.htmlLink,
  };
}

function assertRange(start: string, end: string) {
  const s = Date.parse(start);
  const e = Date.parse(end);
  if (Number.isNaN(s) || Number.isNaN(e)) throw new Error("Invalid start or end date-time.");
  if (e <= s) throw new Error("End must be after start.");
}

/** Google event ids allow base32hex characters; a hex digest of the idempotency key qualifies. */
export const eventIdFor = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 32);

const eventId = z.string().min(1).max(1024).regex(/^[A-Za-z0-9_\-@.]+$/);

export const calendarTools = [
  defineTool({
    name: "calendar_list_events",
    description: "List events on the user's primary Google Calendar in a time range.",
    group: "calendar",
    provider: "google",
    permission: "low",
    external: true,
    input: z.object({
      time_min: isoDateTime.optional().describe("Defaults to now"),
      time_max: isoDateTime.optional(),
      query: z.string().max(200).optional(),
      max_results: z.number().int().min(1).max(50).default(20),
    }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: () => "List calendar events",
    handler: async (ctx, i) => {
      const q = new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: String(i.max_results),
        timeMin: i.time_min ?? new Date().toISOString(),
      });
      if (i.time_max) q.set("timeMax", i.time_max);
      if (i.query) q.set("q", i.query);
      const { data } = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events?${q}`);
      const events = (data?.items ?? []).map(slimEvent);
      return { output: events, summary: `Found ${events.length} event(s)` };
    },
  }),
  defineTool({
    name: "calendar_check_availability",
    description: "Return busy intervals on the user's primary calendar between two times.",
    group: "calendar",
    provider: "google",
    permission: "low",
    external: true,
    input: z.object({ time_min: isoDateTime, time_max: isoDateTime, time_zone: z.string().max(64).optional() }),
    output: anyOutput,
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: () => "Check calendar availability",
    handler: async (ctx, i) => {
      assertRange(i.time_min, i.time_max);
      const { data } = await providerRequest(ctx, "google", `${CAL}/freeBusy`, {
        method: "POST",
        body: { timeMin: i.time_min, timeMax: i.time_max, ...(i.time_zone ? { timeZone: i.time_zone } : {}), items: [{ id: "primary" }] },
      });
      const busy = data?.calendars?.primary?.busy ?? [];
      return { output: { busy, free: busy.length === 0 }, summary: busy.length ? `${busy.length} busy interval(s)` : "Free in that window" };
    },
  }),
  defineTool({
    name: "calendar_create_event",
    description: "Create an event on the user's primary Google Calendar.",
    group: "calendar",
    provider: "google",
    permission: "medium",
    external: true,
    input: z.object(eventFields),
    output: anyOutput,
    timeoutMs: 20_000,
    // Idempotent: the event id is derived from the step's idempotency key, so retries cannot duplicate.
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Create event "${i.summary}" ${i.start} → ${i.end}${i.attendees?.length ? ` with ${i.attendees.join(", ")}` : ""}`,
    handler: async (ctx, i) => {
      assertRange(i.start, i.end);
      const id = eventIdFor(ctx.idempotencyKey);
      let event: any;
      try {
        ({ data: event } = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events`, {
          method: "POST",
          body: { id, ...eventBody(i) },
        }));
      } catch (error) {
        // 409 = this idempotent id already exists (a previous attempt succeeded).
        if (!(error instanceof IntegrationError && error.status === 409)) throw error;
        ({ data: event } = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events/${id}`));
      }
      const check = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events/${encodeURIComponent(event.id)}`);
      return { output: slimEvent(event), summary: `Created "${i.summary}"`, verified: check.data?.status !== "cancelled" };
    },
  }),
  defineTool({
    name: "calendar_update_event",
    description: "Update fields of an existing calendar event (only provided fields change).",
    group: "calendar",
    provider: "google",
    permission: "medium",
    external: true,
    input: z.object({
      event_id: eventId,
      summary: eventFields.summary.optional(),
      description: eventFields.description,
      location: eventFields.location,
      start: isoDateTime.optional(),
      end: isoDateTime.optional(),
      time_zone: eventFields.time_zone,
      attendees: eventFields.attendees,
    }),
    output: anyOutput,
    timeoutMs: 20_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Update event ${i.event_id}${i.summary ? ` → "${i.summary}"` : ""}${i.start ? ` at ${i.start}` : ""}`,
    handler: async (ctx, i) => {
      if (i.start && i.end) assertRange(i.start, i.end);
      const { event_id, ...patch } = i;
      const { data } = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events/${encodeURIComponent(event_id)}`, {
        method: "PATCH",
        body: eventBody(patch),
      });
      const check = await providerRequest(ctx, "google", `${CAL}/calendars/primary/events/${encodeURIComponent(event_id)}`);
      const verified = (!i.summary || check.data?.summary === i.summary) && check.data?.status !== "cancelled";
      return { output: slimEvent(data), summary: `Updated "${data.summary}"`, verified };
    },
  }),
  defineTool({
    name: "calendar_delete_event",
    description: "Delete (cancel) a calendar event. Always requires explicit user confirmation.",
    group: "calendar",
    provider: "google",
    permission: "high",
    external: true,
    input: z.object({ event_id: eventId }),
    output: z.object({ deleted: z.boolean() }),
    timeoutMs: 20_000,
    retry: { maxAttempts: 2, idempotent: true },
    describe: i => `DELETE calendar event ${i.event_id}`,
    handler: async (ctx, i) => {
      const url = `${CAL}/calendars/primary/events/${encodeURIComponent(i.event_id)}`;
      await providerRequest(ctx, "google", url, { method: "DELETE", allowStatus: [204, 410] });
      const check = await providerRequest(ctx, "google", url, { allowStatus: [404, 410] });
      const verified = check.data === null || check.data?.status === "cancelled";
      return { output: { deleted: true }, summary: "Event deleted", verified };
    },
  }),
];
