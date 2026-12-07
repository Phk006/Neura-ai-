import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  defineTool,
  toToolSpec,
  ToolRegistry,
  type ToolDef,
} from "./registry";

function makeTool(name: string, group: "memory" | "gmail", provider?: "google"): ToolDef<{ query: string }> {
  return defineTool({
    name,
    description: `${name} description`,
    group,
    provider,
    permission: group === "memory" ? "low" : "high",
    input: z.object({ query: z.string().min(1) }),
    output: z.object({ ok: z.boolean() }),
    timeoutMs: 5_000,
    retry: { maxAttempts: 2, idempotent: true },
    describe: input => `Run ${name} for ${input.query}`,
    handler: async () => ({ output: { ok: true }, summary: `${name} completed` }),
    external: Boolean(provider),
  });
}

describe("ToolRegistry", () => {
  it("registers tools and filters by selected groups and connected providers", () => {
    const memory = makeTool("memory_search", "memory");
    const gmail = makeTool("gmail_search", "gmail", "google");
    const registry = new ToolRegistry().register(memory, gmail);

    expect(registry.get("memory_search")).toBe(memory);
    expect(registry.all()).toEqual([memory, gmail]);
    expect(registry.available(null, new Set())).toEqual([]);
    expect(registry.available(["gmail"], new Set(["google"]), "action")).toEqual([gmail]);
    expect(registry.available(["gmail"], new Set())).toEqual([]);
    expect(registry.available(["memory"], new Set())).toEqual([memory]);
  });

  it("never exposes writes for retrieval, general or unsupported intents", () => {
    const registry = new ToolRegistry().register(makeTool("gmail_send", "gmail", "google"));
    for (const intent of ["retrieval", "general", "unsupported", "memory"] as const) {
      expect(registry.available(["gmail"], new Set(["google"]), intent)).toEqual([]);
    }
    expect(registry.available([], new Set(["google"]), "action")).toEqual([]);
    expect(registry.available(null, new Set(["google"]), "workflow")).toEqual([]);
    expect(registry.available(["gmail"], new Set(["google"]), "workflow")).toHaveLength(1);
  });

  it("rejects duplicate names without replacing the original tool", () => {
    const original = makeTool("memory_search", "memory");
    const duplicate = makeTool("memory_search", "memory");
    const registry = new ToolRegistry().register(original);

    expect(() => registry.register(duplicate)).toThrow("Duplicate tool memory_search");
    expect(registry.all()).toEqual([original]);
  });

  it("validates tool names at definition time", () => {
    expect(() => defineTool({ ...makeTool("memory_search", "memory"), name: "Bad Name" })).toThrow(
      "Invalid tool name Bad Name"
    );
  });

  it("converts input Zod schemas to function specs and annotates risky tools", () => {
    const spec = toToolSpec(makeTool("gmail_search", "gmail", "google"));

    expect(spec).toMatchObject({
      type: "function",
      function: {
        name: "gmail_search",
        description: "gmail_search description [HIGH risk: requires user approval]",
      },
    });
    expect(spec.function.parameters).toMatchObject({
      type: "object",
      properties: { query: { type: "string", minLength: 1 } },
      required: ["query"],
    });
    expect(spec.function.parameters).not.toHaveProperty("$schema");
  });
});
