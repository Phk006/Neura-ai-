import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { IntegrationProvider, Permission } from "@shared/neura";
import * as repo from "../repos";
import type { IntegrationSummary, StepRow, TaskRow } from "../repos";
import { registry } from "../tools";
import type { ToolContext, ToolDef } from "../tools/registry";
import { IntegrationError } from "../integrations/http";
import * as llm from "./llm";
import type { StreamResult, ToolCall } from "./llm";
import * as router from "./router";
import {
  cancelTask,
  recoverAgent,
  resumeAgent,
  runAgent,
  TASK_STATE_VERSION,
  type Emit,
  type TaskState,
} from "./engine";

vi.mock("../repos", async () => {
  const actual = await vi.importActual<typeof import("../repos")>("../repos");
  return {
    ...actual,
    getPreferences: vi.fn(),
    listIntegrations: vi.fn(),
    getProfile: vi.fn(),
    listMemories: vi.fn(),
    getConversation: vi.fn(),
    listMessages: vi.fn(),
    getFile: vi.fn(),
    createConversation: vi.fn(),
    addMessage: vi.fn(),
    touchConversation: vi.fn(),
    createTask: vi.fn(),
    getTask: vi.fn(),
    claimTask: vi.fn(),
    heartbeatTask: vi.fn(),
    checkpointTask: vi.fn(),
    transitionTask: vi.fn(),
    transitionOwnedTask: vi.fn(),
    releaseTask: vi.fn(),
    awaitApprovalTask: vi.fn(),
    listSteps: vi.fn(),
    insertStepOwned: vi.fn(),
    updateStepOwned: vi.fn(),
    updateStep: vi.fn(),
    decideStepOwned: vi.fn(),
    logActivity: vi.fn(),
  };
});

vi.mock("./router", async () => {
  const actual = await vi.importActual<typeof import("./router")>("./router");
  return { ...actual, routeRequest: vi.fn() };
});

vi.mock("./llm", async () => {
  const actual = await vi.importActual<typeof import("./llm")>("./llm");
  return { ...actual, streamChat: vi.fn() };
});

const db = { user: { id: "user-1" }, sb: {} } as never;
const now = () => new Date().toISOString();
const expired = () => new Date(Date.now() - 1_000).toISOString();
const future = () => new Date(Date.now() + 90_000).toISOString();
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const route = (patch: Partial<router.RouteDecision> = {}): router.RouteDecision => ({
  intent: "action",
  title: "Test action",
  plan: [{ step: "Perform the test action", tool_group: "memory" }],
  toolGroups: ["memory"],
  ...patch,
});

const call = (id: string, name: string, input: unknown = { value: "fixture" }): ToolCall => ({
  id,
  type: "function",
  function: { name, arguments: JSON.stringify(input) },
});

const emptyStream = (content = "Done."): StreamResult => ({ content, toolCalls: [], finishReason: "stop" });

const baseState = (patch: Partial<TaskState> = {}): TaskState => ({
  version: TASK_STATE_VERSION,
  messages: [{ role: "user", content: "fixture" }],
  toolGroups: ["memory"],
  intent: "action",
  pending: [],
  text: "",
  voice: false,
  activeBatch: null,
  approvalDecisions: {},
  rejectedInputs: [],
  modelTurns: 0,
  toolCallCount: 0,
  ...patch,
});

const baseTask = (patch: Partial<TaskRow> = {}): TaskRow => ({
  id: "task-1",
  conversation_id: "conversation-1",
  objective: "fixture",
  intent: "action",
  plan: [{ step: "Perform the test action", tool_group: "memory" }],
  status: "running",
  step_count: 0,
  max_steps: 8,
  state: baseState(),
  result: null,
  error: null,
  created_at: now(),
  updated_at: now(),
  completed_at: null,
  worker_token: null,
  lease_expires_at: expired(),
  ...patch,
});

const baseStep = (patch: Partial<StepRow> = {}): StepRow => ({
  id: "step-1",
  task_id: "task-1",
  seq: 1,
  tool_name: "workflow_medium",
  tool_call_id: "call-1",
  permission: "medium",
  input: { value: "fixture" },
  output: null,
  status: "running",
  attempts: 0,
  idempotency_key: "task-1:call-1",
  verified: false,
  error: null,
  duration_ms: null,
  created_at: now(),
  updated_at: now(),
  ...patch,
});

type Fixture = {
  task: TaskRow;
  steps: StepRow[];
  integrations: IntegrationSummary[];
};

let fixture: Fixture;
let messageId = 0;

const toolOutput = (input: unknown) => ({ ok: true, value: (input as { value: string }).value });

type FixtureTool = ToolDef<{ value: string }> & { handler: ReturnType<typeof vi.fn> };

function makeTool(
  name: string,
  permission: Permission,
  retry: { maxAttempts: number; idempotent: boolean },
  provider?: IntegrationProvider,
) {
  const handler = vi.fn(async (_ctx: ToolContext, input: { value: string }) => ({
    output: toolOutput(input),
    summary: `${name} completed`,
    verified: permission === "low" ? undefined : true,
  }));
  const tool = {
    name,
    description: `Fixture ${name}`,
    group: "memory",
    provider,
    permission,
    input: z.object({ value: z.string().min(1) }).strict(),
    output: z.object({ ok: z.boolean(), value: z.string() }),
    timeoutMs: 5_000,
    retry,
    describe: input => `${name}(${input.value})`,
    handler,
    external: false,
  } as FixtureTool;
  registry.register(tool);
  return tool;
}

const lowTool = makeTool("workflow_low", "low", { maxAttempts: 2, idempotent: true });
const mediumTool = makeTool("workflow_medium", "medium", { maxAttempts: 1, idempotent: false });
const highTool = makeTool("workflow_high", "high", { maxAttempts: 1, idempotent: false });
const idempotentTool = makeTool("workflow_idem", "medium", { maxAttempts: 2, idempotent: true });
const nonIdempotentTool = makeTool("workflow_nonidem", "medium", { maxAttempts: 1, idempotent: false });
const connectedTool = makeTool("workflow_connected", "medium", { maxAttempts: 1, idempotent: false }, "google");
const allTools = [lowTool, mediumTool, highTool, idempotentTool, nonIdempotentTool, connectedTool];

function installFixture(options: Partial<Fixture> = {}) {
  fixture = {
    task: baseTask(options.task),
    steps: options.steps ? options.steps.map(copy) : [],
    integrations: options.integrations ?? [],
  };
  messageId = 0;
  for (const tool of allTools) tool.handler.mockReset().mockImplementation(async (_ctx: ToolContext, input: { value: string }) => ({
    output: toolOutput(input),
    summary: `${tool.name} completed`,
    verified: tool.permission === "low" ? undefined : true,
  }));

  vi.mocked(repo.getPreferences).mockResolvedValue({
    voice_auto_speak: true,
    voice_rate: 100,
    voice_lang: "en-US",
    max_steps: 8,
    require_approval_medium: true,
  });
  vi.mocked(repo.listIntegrations).mockImplementation(async () => copy(fixture.integrations));
  vi.mocked(repo.getProfile).mockResolvedValue(null);
  vi.mocked(repo.listMemories).mockResolvedValue([]);
  vi.mocked(repo.getConversation).mockResolvedValue({ id: "conversation-1", title: "Fixture" });
  vi.mocked(repo.listMessages).mockResolvedValue([]);
  vi.mocked(repo.getFile).mockResolvedValue(null);
  vi.mocked(repo.createConversation).mockResolvedValue({ id: "conversation-1", title: "Fixture" });
  vi.mocked(repo.addMessage).mockImplementation(async () => ({ id: `message-${++messageId}` }));
  vi.mocked(repo.touchConversation).mockResolvedValue(undefined);
  vi.mocked(repo.logActivity).mockResolvedValue(undefined);
  vi.mocked(repo.getTask).mockImplementation(async () => copy(fixture.task));
  vi.mocked(repo.createTask).mockImplementation(async () => {
    fixture.task = baseTask({ state: null, lease_expires_at: null });
    return { id: fixture.task.id };
  });
  vi.mocked(repo.claimTask).mockImplementation(async (_db, _id, workerToken, options = {}) => {
    const statuses = options.statuses ?? ["running"];
    if (!statuses.includes(fixture.task.status)) return false;
    const leaseLive = fixture.task.lease_expires_at && new Date(fixture.task.lease_expires_at).getTime() > Date.now();
    if (leaseLive || (!fixture.task.lease_expires_at && options.allowNullLease === false)) return false;
    fixture.task.worker_token = workerToken;
    fixture.task.lease_expires_at = future();
    // Approval claims become ordinary running claims before checkpoint/step writes.
    if (statuses.includes("awaiting_approval")) fixture.task.status = "running";
    return true;
  });
  vi.mocked(repo.heartbeatTask).mockImplementation(async (_db, _id, workerToken) => {
    const owned = fixture.task.status === "running" && fixture.task.worker_token === workerToken;
    if (owned) fixture.task.lease_expires_at = future();
    return owned;
  });
  vi.mocked(repo.checkpointTask).mockImplementation(async (_db, _id, workerToken, state, stepCount) => {
    if (!isLiveOwner(workerToken)) return false;
    fixture.task.state = copy(state);
    if (stepCount !== undefined) fixture.task.step_count = stepCount;
    return true;
  });
  vi.mocked(repo.transitionTask).mockImplementation(async (_db, _id, statuses, patch) => {
    if (!statuses.includes(fixture.task.status)) return false;
    fixture.task = { ...fixture.task, ...copy(patch), status: patch.status ?? fixture.task.status } as TaskRow;
    return true;
  });
  vi.mocked(repo.transitionOwnedTask).mockImplementation(async (_db, _id, workerToken, status, patch = {}) => {
    if (!isLiveOwner(workerToken)) return false;
    fixture.task = { ...fixture.task, ...copy(patch), status, worker_token: null, lease_expires_at: null } as TaskRow;
    return true;
  });
  vi.mocked(repo.releaseTask).mockImplementation(async (_db, _id, workerToken) => {
    if (fixture.task.status !== "running" || fixture.task.worker_token !== workerToken) return false;
    fixture.task.worker_token = null;
    fixture.task.lease_expires_at = null;
    return true;
  });
  vi.mocked(repo.awaitApprovalTask).mockImplementation(async (_db, _id, workerToken, state) => {
    if (!isLiveOwner(workerToken)) return false;
    fixture.task.status = "awaiting_approval";
    fixture.task.state = copy(state);
    fixture.task.worker_token = null;
    fixture.task.lease_expires_at = null;
    return true;
  });
  vi.mocked(repo.listSteps).mockImplementation(async () => fixture.steps.map(copy));
  vi.mocked(repo.insertStepOwned).mockImplementation(async (_db, taskId, workerToken, row) => {
    if (!isLiveOwner(workerToken)) return null;
    const inserted = baseStep({
      ...copy(row),
      id: `step-${fixture.steps.length + 1}`,
      task_id: taskId,
      output: null,
      attempts: 0,
      verified: false,
      error: null,
      duration_ms: null,
      created_at: now(),
      updated_at: now(),
    });
    fixture.steps.push(inserted);
    return copy(inserted);
  });
  vi.mocked(repo.updateStepOwned).mockImplementation(async (_db, _taskId, stepId, workerToken, patch) => {
    if (!isLiveOwner(workerToken)) return false;
    const step = fixture.steps.find(s => s.id === stepId);
    if (!step) return false;
    Object.assign(step, copy(patch), { updated_at: now() });
    return true;
  });
  vi.mocked(repo.updateStep).mockImplementation(async (_db, stepId, patch) => {
    const step = fixture.steps.find(s => s.id === stepId);
    if (step) Object.assign(step, copy(patch), { updated_at: now() });
  });
  vi.mocked(repo.decideStepOwned).mockImplementation(async (_db, _taskId, stepId, workerToken, status) => {
    if (!isLiveOwner(workerToken)) return null;
    const step = fixture.steps.find(s => s.id === stepId);
    if (!step || step.status !== "pending_approval") return null;
    step.status = status;
    step.updated_at = now();
    return copy(step);
  });
}

function isLiveOwner(workerToken: string) {
  return fixture.task.status === "running" && fixture.task.worker_token === workerToken &&
    Boolean(fixture.task.lease_expires_at && new Date(fixture.task.lease_expires_at).getTime() > Date.now());
}

function configureRoute(next: router.RouteDecision = route()) {
  vi.mocked(router.routeRequest).mockResolvedValue(next);
}

function configureStream(...responses: StreamResult[]) {
  const queue = [...responses];
  vi.mocked(llm.streamChat).mockImplementation(async options => {
    const response = queue.shift() ?? emptyStream();
    if (response.content) options.onDelta?.(response.content);
    return response;
  });
}

function runOptions(emit: Emit) {
  return {
    db,
    message: "perform fixture action",
    conversationId: "conversation-1",
    timezone: "UTC",
    voice: false,
    emit,
    signal: new AbortController().signal,
  };
}

function recoveryOptions(emit: Emit) {
  return { db, taskId: "task-1", emit, signal: new AbortController().signal };
}

function resumeOptions(stepIds: string[], approvals: boolean[], emit: Emit) {
  return {
    db,
    taskId: "task-1",
    decisions: stepIds.map((stepId, index) => ({ stepId, approve: approvals[index] })),
    emit,
    signal: new AbortController().signal,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  installFixture();
  configureRoute();
  configureStream();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("agent workflow behavior", () => {
  it("approves an action, invokes its handler, persists verified success, and completes", async () => {
    const emit = vi.fn();
    configureStream(
      { content: "", toolCalls: [call("approve-1", mediumTool.name, { value: "approved" })], finishReason: "tool_calls" },
      emptyStream("The approved action is complete."),
    );

    await runAgent(runOptions(emit));
    expect(fixture.task.status).toBe("awaiting_approval");
    expect(fixture.steps[0]).toMatchObject({ status: "pending_approval", input: { value: "approved" } });
    expect(mediumTool.handler).not.toHaveBeenCalled();

    await resumeAgent(resumeOptions([fixture.steps[0].id], [true], emit));

    expect(mediumTool.handler).toHaveBeenCalledTimes(1);
    expect(mediumTool.handler.mock.calls[0][0].idempotencyKey).toBe("task-1:approve-1");
    expect(fixture.steps[0]).toMatchObject({ status: "succeeded", verified: true, attempts: 1, output: { ok: true, value: "approved" } });
    expect(fixture.task.status).toBe("completed");
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "done", taskId: "task-1", status: "completed" }));
  });

  it("rejects an approval without invoking the handler", async () => {
    const emit = vi.fn();
    configureStream(
      { content: "", toolCalls: [call("reject-1", highTool.name)], finishReason: "tool_calls" },
      emptyStream("I will not perform the rejected action."),
    );

    await runAgent(runOptions(emit));
    await resumeAgent(resumeOptions([fixture.steps[0].id], [false], emit));

    expect(highTool.handler).not.toHaveBeenCalled();
    expect(fixture.steps[0]).toMatchObject({ status: "rejected", attempts: 0 });
    expect(fixture.task.status).toBe("completed");
  });

  it("processes every decision in a multi-action approval batch", async () => {
    const emit = vi.fn();
    configureStream(
      { content: "", toolCalls: [call("multi-medium", mediumTool.name), call("multi-high", highTool.name)], finishReason: "tool_calls" },
      emptyStream("Both approved actions are complete."),
    );

    await runAgent(runOptions(emit));
    expect(fixture.steps).toHaveLength(2);
    await resumeAgent(resumeOptions(fixture.steps.map(s => s.id), [true, true], emit));

    expect(mediumTool.handler).toHaveBeenCalledTimes(1);
    expect(highTool.handler).toHaveBeenCalledTimes(1);
    expect(fixture.steps.every(s => s.status === "succeeded")).toBe(true);
    expect(fixture.task.status).toBe("completed");
  });

  it("does not execute a duplicate resume after the approval claim is won", async () => {
    const emit = vi.fn();
    configureStream(
      { content: "", toolCalls: [call("duplicate-1", mediumTool.name)], finishReason: "tool_calls" },
      emptyStream("Completed once."),
    );
    await runAgent(runOptions(emit));

    const first = resumeAgent(resumeOptions([fixture.steps[0].id], [true], emit));
    const second = resumeAgent(resumeOptions([fixture.steps[0].id], [true], emit));
    const results = await Promise.allSettled([first, second]);

    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(mediumTool.handler).toHaveBeenCalledTimes(1);
    expect(fixture.steps[0].status).toBe("succeeded");
  });

  it("cancels an in-flight action without a later step write or completed task", async () => {
    const emit = vi.fn();
    let started!: () => void;
    const startedPromise = new Promise<void>(resolve => { started = resolve; });
    lowTool.handler.mockImplementation(async ({ signal }: ToolContext) => {
      started();
      await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
      throw new Error("aborted by cancellation");
    });
    configureStream({ content: "", toolCalls: [call("cancel-1", lowTool.name)], finishReason: "tool_calls" });

    const running = runAgent(runOptions(emit));
    await startedPromise;
    await cancelTask(db, "task-1");
    await running;

    expect(fixture.task.status).toBe("cancelled");
    expect(fixture.task.completed_at).not.toBeNull();
    expect(fixture.steps[0].status).toBe("running");
    expect(repo.transitionOwnedTask).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalledWith(expect.objectContaining({ type: "done", status: "completed" }));
  });

  it("stops after lease ownership is lost and never marks the task completed", async () => {
    const emit = vi.fn();
    lowTool.handler.mockImplementation(async () => {
      fixture.task.worker_token = "another-worker";
      return { output: { ok: true, value: "late" }, summary: "late result" };
    });
    configureStream({ content: "", toolCalls: [call("lease-1", lowTool.name)], finishReason: "tool_calls" });

    await runAgent(runOptions(emit));

    expect(lowTool.handler).toHaveBeenCalledTimes(1);
    expect(fixture.task.status).toBe("running");
    expect(fixture.steps[0].status).toBe("running");
    expect(repo.transitionOwnedTask).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalledWith(expect.objectContaining({ type: "done", status: "completed" }));
  });
});

describe("durable recovery behavior", () => {
  it("reuses a terminal succeeded step without running its handler again", async () => {
    const emit = vi.fn();
    const action = call("recovered-succeeded", mediumTool.name);
    const step = baseStep({
      id: "step-succeeded",
      tool_call_id: action.id,
      status: "succeeded",
      output: { ok: true, value: "already done" },
      verified: true,
      attempts: 1,
    });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } } }) }),
      steps: [step],
    });
    configureStream(emptyStream("Recovered without replay."));

    await recoverAgent(recoveryOptions(emit));

    expect(mediumTool.handler).not.toHaveBeenCalled();
    expect(fixture.steps[0]).toMatchObject({ status: "succeeded", output: { value: "already done" }, attempts: 1 });
    expect(fixture.task.status).toBe("completed");
  });

  it("retries an interrupted idempotent step at most maxAttempts with one stable idempotency key", async () => {
    const emit = vi.fn();
    const action = call("recovered-idem", idempotentTool.name, { value: "retry-me" });
    const step = baseStep({
      id: "step-idem",
      tool_name: idempotentTool.name,
      tool_call_id: action.id,
      permission: "medium",
      status: "running",
      attempts: 0,
      idempotency_key: "task-1:recovered-idem",
    });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } }, approvalDecisions: { [step.id]: true } }) }),
      steps: [step],
    });
    let attempts = 0;
    idempotentTool.handler.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) throw new IntegrationError("temporary provider failure", "internal", 503, true, "upstream");
      return { output: { ok: true, value: "retry-me" }, summary: "retried successfully", verified: true };
    });
    configureStream(emptyStream("Recovered after a retry."));
    vi.spyOn(Math, "random").mockReturnValue(0);

    await recoverAgent(recoveryOptions(emit));

    expect(idempotentTool.handler).toHaveBeenCalledTimes(2);
    expect(idempotentTool.handler.mock.calls.map(c => c[0].idempotencyKey)).toEqual([
      "task-1:recovered-idem",
      "task-1:recovered-idem",
    ]);
    expect(fixture.steps[0]).toMatchObject({ status: "succeeded", attempts: 2, verified: true });
    expect(fixture.task.status).toBe("completed");
  });

  it("does not replay an interrupted non-idempotent step with an unknown outcome", async () => {
    const emit = vi.fn();
    const action = call("recovered-nonidem", nonIdempotentTool.name);
    const step = baseStep({
      id: "step-nonidem",
      tool_name: nonIdempotentTool.name,
      tool_call_id: action.id,
      permission: "medium",
      attempts: 1,
      status: "running",
    });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } }, approvalDecisions: { [step.id]: true } }) }),
      steps: [step],
    });
    configureStream(emptyStream("The interrupted action was not replayed."));

    await recoverAgent(recoveryOptions(emit));

    expect(nonIdempotentTool.handler).not.toHaveBeenCalled();
    expect(fixture.steps[0].status).toBe("failed");
    expect(fixture.steps[0].error).toContain("Outcome unknown");
  });

  it("keeps an interrupted pending approval waiting and does not invoke its handler", async () => {
    const emit = vi.fn();
    const action = call("recovered-pending", highTool.name);
    const step = baseStep({ id: "step-pending", tool_name: highTool.name, tool_call_id: action.id, permission: "high", status: "pending_approval" });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } } }) }),
      steps: [step],
    });

    await recoverAgent(recoveryOptions(emit));

    expect(highTool.handler).not.toHaveBeenCalled();
    expect(fixture.task.status).toBe("awaiting_approval");
    expect(fixture.steps[0].status).toBe("pending_approval");
    expect(llm.streamChat).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "approval" }));
  });

  it("marks an approved recovered action failed when its integration is disconnected", async () => {
    const emit = vi.fn();
    const action = call("recovered-disconnected", connectedTool.name);
    const step = baseStep({
      id: "step-disconnected",
      tool_name: connectedTool.name,
      tool_call_id: action.id,
      permission: "medium",
      status: "running",
    });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } }, approvalDecisions: { [step.id]: true } }) }),
      steps: [step],
      integrations: [],
    });
    configureStream(emptyStream("The disconnected action was not run."));

    await recoverAgent(recoveryOptions(emit));

    expect(connectedTool.handler).not.toHaveBeenCalled();
    expect(fixture.steps[0].status).toBe("failed");
    expect(fixture.steps[0].error).toContain("disconnected");
    expect(fixture.task.status).toBe("completed");
  });

  it("rejects stored invalid arguments during recovery without invoking a handler", async () => {
    const emit = vi.fn();
    const action = call("recovered-invalid", mediumTool.name, { value: "not used" });
    const step = baseStep({
      id: "step-invalid",
      tool_name: mediumTool.name,
      tool_call_id: action.id,
      permission: "medium",
      input: { wrong: true },
      status: "running",
    });
    installFixture({
      task: baseTask({ state: baseState({ activeBatch: { calls: [action], stepIds: { [action.id]: step.id } }, approvalDecisions: { [step.id]: true } }) }),
      steps: [step],
    });
    configureStream(emptyStream("The invalid stored action was not run."));

    await recoverAgent(recoveryOptions(emit));

    expect(mediumTool.handler).not.toHaveBeenCalled();
    expect(fixture.steps[0]).toMatchObject({ status: "failed", error: "Stored arguments failed validation." });
    expect(fixture.task.status).toBe("completed");
  });
});

describe("routing, validation, and bounds", () => {
  it("fails a routing failure without making an agent-model call", async () => {
    const emit = vi.fn();
    configureRoute(route({ intent: "unsupported", plan: [], toolGroups: [], routingFailed: true }));

    await runAgent(runOptions(emit));

    expect(llm.streamChat).not.toHaveBeenCalled();
    expect(allTools.every(tool => tool.handler.mock.calls.length === 0)).toBe(true);
    expect(fixture.task.status).toBe("failed");
    expect(fixture.task.error).toContain("could not safely classify");
  });

  it("denies an invalid tool call when the routed intent exposes no tools", async () => {
    const emit = vi.fn();
    configureRoute(route({ intent: "general", plan: [{ step: "Answer", tool_group: null }], toolGroups: [] }));
    configureStream(
      { content: "", toolCalls: [call("invalid-tool-call", "not_registered_tool")], finishReason: "tool_calls" },
      emptyStream("No tool was used."),
    );

    await runAgent(runOptions(emit));

    expect(allTools.every(tool => tool.handler.mock.calls.length === 0)).toBe(true);
    expect(fixture.steps).toHaveLength(0);
    expect(fixture.task.status).toBe("completed");
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "done", status: "completed" }));
  });

  it("stops before preparing calls when the maximum tool-call bound is exceeded", async () => {
    const emit = vi.fn();
    const calls = Array.from({ length: 65 }, (_, index) => call(`bound-${index}`, lowTool.name));
    configureStream({ content: "", toolCalls: calls, finishReason: "tool_calls" });

    await runAgent(runOptions(emit));

    expect(llm.streamChat).toHaveBeenCalledTimes(1);
    expect(allTools.every(tool => tool.handler.mock.calls.length === 0)).toBe(true);
    expect(fixture.steps).toHaveLength(0);
    expect(fixture.task.status).toBe("failed");
    expect(fixture.task.error).toContain("Tool-call limit reached");
  });
});
