import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ jsonChat: vi.fn(), log: vi.fn() }));
vi.mock("./llm", () => ({ jsonChat: fake.jsonChat, MODELS: { router: "test-router" } }));
vi.mock("../lib/logger", () => ({ log: fake.log }));
import { missingIntegrations, routeRequest } from "./router";

const request = () => ({ message: "Summarise my email", history: [], connected: new Set<"google">(["google"]), hasAttachments: false, signal: new AbortController().signal });
const valid = (intent = "retrieval", groups = ["gmail"]) => ({ intent, title: "Email summary", plan: [{ step: "Search email", tool_group: "gmail" }], tool_groups: groups });
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("fail-closed request routing", () => {
  it("selects only classified tool groups", async () => {
    fake.jsonChat.mockResolvedValue(valid());
    expect(await routeRequest(request())).toMatchObject({ intent: "retrieval", toolGroups: ["gmail"] });
  });
  it("exposes no tools and logs the router failure even with connected providers and attachments", async () => {
    fake.jsonChat.mockRejectedValue(new Error("router offline"));
    expect(await routeRequest({ ...request(), hasAttachments: true })).toMatchObject({ routingFailed: true, intent: "unsupported", toolGroups: [] });
    expect(fake.log).toHaveBeenCalledWith("warn", "router_fallback", expect.objectContaining({ policy: "no_tools" }));
  });
  it.each([
    { ...valid(), intent: "send_everything" },
    { ...valid(), tool_groups: ["payments"] },
    { ...valid(), plan: [{ step: "Do something", tool_group: "unknown" }] },
    { ...valid(), extra: "grant access" },
    { ...valid(), title: "" },
    null,
  ])("fails closed for invalid output %j", async output => {
    fake.jsonChat.mockResolvedValue(output);
    expect(await routeRequest(request())).toMatchObject({ routingFailed: true, toolGroups: [] });
  });
  it.each(["general", "unsupported"])("denies tool groups for %s even if the model returns them", async intent => {
    fake.jsonChat.mockResolvedValue(valid(intent));
    expect((await routeRequest({ ...request(), hasAttachments: true })).toolGroups).toEqual([]);
  });
  it("deduplicates selected groups and includes attached documents only after a valid classification", async () => {
    fake.jsonChat.mockResolvedValue(valid("retrieval", ["gmail", "gmail"]));
    expect((await routeRequest({ ...request(), hasAttachments: true })).toolGroups).toEqual(["gmail", "documents"]);
  });
  it("adds the memory group for an explicit memory intent", async () => {
    fake.jsonChat.mockResolvedValue(valid("memory", []));
    expect((await routeRequest(request())).toolGroups).toEqual(["memory"]);
  });
  it("does not turn cancellation into a usable fallback", async () => {
    const ctrl = new AbortController(); ctrl.abort();
    fake.jsonChat.mockRejectedValue(new Error("aborted"));
    await expect(routeRequest({ ...request(), signal: ctrl.signal })).rejects.toThrow("aborted");
    expect(fake.log).not.toHaveBeenCalled();
  });
  it("reports missing integrations once and ignores local groups", () => {
    expect(missingIntegrations(["gmail", "calendar", "memory", "documents", "notion"], new Set())).toEqual(["google", "notion"]);
    expect(missingIntegrations(["gmail", "calendar"], new Set(["google"]))).toEqual([]);
  });
});
