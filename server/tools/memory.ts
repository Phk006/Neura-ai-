import { z } from "zod";
import { MEMORY_CATEGORIES } from "@shared/neura";
import { createMemory, deleteMemory, getFile, listFiles, listMemories } from "../repos";
import { containsCredential } from "../security/contentSafety";
import { defineTool } from "./registry";

const memoryOut = z.object({ id: z.string(), category: z.string(), content: z.string() });

export const memoryTools = [
  defineTool({
    name: "memory_search",
    description: "Search the user's saved memories (preferences, projects, saved info, workflows, instructions).",
    group: "memory",
    permission: "low",
    external: false,
    input: z.object({
      query: z.string().max(100).optional().describe("Keyword to match; omit to list recent memories"),
      category: z.enum(MEMORY_CATEGORIES).optional(),
    }),
    output: z.array(memoryOut),
    timeoutMs: 8_000,
    retry: { maxAttempts: 2, idempotent: true },
    describe: i => `Search memories${i.query ? ` for "${i.query}"` : ""}`,
    handler: async (ctx, i) => {
      const rows = await listMemories(ctx.db, { query: i.query, category: i.category, limit: 25 });
      return {
        output: rows.map(r => ({ id: r.id, category: r.category, content: r.content })),
        summary: `Found ${rows.length} memor${rows.length === 1 ? "y" : "ies"}`,
      };
    },
  }),
  defineTool({
    name: "memory_save",
    description:
      "Save a durable memory the user explicitly asked NEURA to remember. Never save passwords, API keys, tokens or other credentials.",
    group: "memory",
    permission: "medium",
    external: false,
    input: z.object({
      category: z.enum(MEMORY_CATEGORIES),
      content: z.string().min(1).max(2000),
    }),
    output: memoryOut,
    timeoutMs: 8_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `Remember (${i.category}): "${i.content.slice(0, 140)}"`,
    handler: async (ctx, i) => {
      if (containsCredential(i.content)) {
        throw new Error("Refused: this looks like a credential. NEURA AI never stores passwords, keys or tokens in memory.");
      }
      const row = await createMemory(ctx.db, i.category, i.content.trim(), "assistant");
      const check = await listMemories(ctx.db, { limit: 5 });
      return {
        output: { id: row.id, category: row.category, content: row.content },
        summary: `Saved ${i.category} memory`,
        verified: check.some(m => m.id === row.id),
      };
    },
  }),
  defineTool({
    name: "memory_delete",
    description: "Delete one saved memory by id.",
    group: "memory",
    permission: "high",
    external: false,
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ deleted: z.boolean() }),
    timeoutMs: 8_000,
    retry: { maxAttempts: 1, idempotent: true },
    describe: i => `Delete memory ${i.id}`,
    handler: async (ctx, i) => {
      const deleted = await deleteMemory(ctx.db, i.id);
      if (!deleted) throw new Error("Memory not found.");
      return { output: { deleted }, summary: "Deleted memory", verified: true };
    },
  }),
];

export const documentTools = [
  defineTool({
    name: "documents_list",
    description: "List documents the user uploaded to NEURA AI (PDF, TXT, DOCX, CSV).",
    group: "documents",
    permission: "low",
    external: false,
    input: z.object({}),
    output: z.array(z.object({ id: z.string(), filename: z.string(), text_length: z.number(), status: z.string() })),
    timeoutMs: 8_000,
    retry: { maxAttempts: 2, idempotent: true },
    describe: () => "List uploaded documents",
    handler: async ctx => {
      const rows = await listFiles(ctx.db, 50);
      return {
        output: rows.map(r => ({ id: r.id, filename: r.filename, text_length: r.text_length, status: r.status, uploaded: r.created_at })),
        summary: `${rows.length} document(s)`,
      };
    },
  }),
  defineTool({
    name: "documents_read",
    description: "Read the extracted text of an uploaded document. Use offset to page through long documents.",
    group: "documents",
    permission: "low",
    external: true,
    input: z.object({
      file_id: z.string().uuid(),
      offset: z.number().int().min(0).default(0),
      max_chars: z.number().int().min(500).max(20_000).default(12_000),
    }),
    output: z.object({ filename: z.string(), text: z.string(), offset: z.number(), total_chars: z.number(), has_more: z.boolean() }),
    timeoutMs: 10_000,
    retry: { maxAttempts: 2, idempotent: true },
    describe: i => `Read document ${i.file_id}`,
    handler: async (ctx, i) => {
      const f = await getFile(ctx.db, i.file_id, true);
      if (!f) throw new Error("Document not found.");
      if (f.status !== "ready" || !f.extracted_text) throw new Error(`No extractable text in ${f.filename}.`);
      const text = f.extracted_text.slice(i.offset, i.offset + i.max_chars);
      return {
        output: { filename: f.filename, text, offset: i.offset, total_chars: f.extracted_text.length, has_more: i.offset + i.max_chars < f.extracted_text.length },
        summary: `Read ${text.length.toLocaleString()} characters of ${f.filename}`,
      };
    },
  }),
];
