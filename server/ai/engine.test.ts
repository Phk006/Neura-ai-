import { describe, expect, it, vi, afterEach } from "vitest";
import * as repo from "../repos";
import {
  getRecoveryInfo,
  recoverAgent,
  MAX_RUN_MS,
  MAX_TOOL_CALLS,
  TASK_STATE_VERSION,
  type TaskState,
} from "./engine";

const emit = vi.fn();
const validState = (): TaskState => ({
  version: TASK_STATE_VERSION,
  messages: [{ role: "user", content: "resume" }],
  toolGroups: [],
  intent: "general",
  pending: [],
  text: "",
  voice: false,
  activeBatch: null,
  approvalDecisions: {},
  rejectedInputs: [],
  modelTurns: 0,
  toolCallCount: 0,
});

const task = (patch: Record<string, unknown> = {}) => ({
  id: "task-1",
  conversation_id: "conversation-1",
  objective: "resume",
  intent: "general",
  plan: [],
  status: "running" as const,
  step_count: 0,
  max_steps: 8,
  state: validState(),
  result: null,
  error: null,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
  completed_at: null,
  worker_token: null,
  lease_expires_at: new Date(Date.now() - 1_000).toISOString(),
  ...patch,
});

const db = { user: { id: "user-1" }, sb: {} } as never;

afterEach(() => {
  vi.restoreAllMocks();
  emit.mockReset();
});

describe("getRecoveryInfo", () => {
  it("permits only expired running tasks with a version 2 checkpoint", () => {
    expect(getRecoveryInfo(task())).toMatchObject({ canRecover: true });
    expect(getRecoveryInfo(task({ lease_expires_at: new Date(Date.now() + 60_000).toISOString() }))).toMatchObject({ canRecover: false });
    expect(getRecoveryInfo(task({ state: null }))).toMatchObject({ canRecover: false });
    expect(getRecoveryInfo(task({ state: { version: 1 } }))).toMatchObject({ canRecover: false });
  });

  it("does not offer recovery for terminal or approval-waiting tasks", () => {
    expect(getRecoveryInfo(task({ status: "completed" }))).toMatchObject({ canRecover: false });
    expect(getRecoveryInfo(task({ status: "failed" }))).toMatchObject({ canRecover: false });
    expect(getRecoveryInfo(task({ status: "cancelled" }))).toMatchObject({ canRecover: false });
    expect(getRecoveryInfo(task({ status: "awaiting_approval" }))).toMatchObject({ canRecover: false });
  });
});

describe("recoverAgent", () => {
  it("reuses a completed task without claiming it or invoking tools", async () => {
    vi.spyOn(repo, "getTask").mockResolvedValue(task({ status: "completed", lease_expires_at: null }));
    const claim = vi.spyOn(repo, "claimTask");

    await recoverAgent({ db, taskId: "task-1", emit, signal: new AbortController().signal });

    expect(claim).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith({ type: "done", taskId: "task-1", status: "completed" });
  });

  it("rejects a missing/corrupt checkpoint honestly and leaves cancellation available", async () => {
    vi.spyOn(repo, "getTask").mockResolvedValue(task({ state: null }));
    const claim = vi.spyOn(repo, "claimTask");

    await recoverAgent({ db, taskId: "task-1", emit, signal: new AbortController().signal });

    expect(claim).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "error", message: expect.stringContaining("No valid version 2") }));
    expect(emit).toHaveBeenCalledWith({ type: "done", taskId: "task-1", status: "running" });
  });

  it("fails a duplicate recovery claim before any worker can replay a step", async () => {
    vi.spyOn(repo, "getTask").mockResolvedValue(task());
    const claim = vi.spyOn(repo, "claimTask").mockResolvedValue(false);

    await expect(recoverAgent({ db, taskId: "task-1", emit, signal: new AbortController().signal })).rejects.toThrow("already recovered");
    expect(claim).toHaveBeenCalledTimes(1);
  });
});

describe("durability limits", () => {
  it("keeps recovery bounded by an explicit wall-clock and tool-call budget", () => {
    expect(MAX_RUN_MS).toBe(600_000);
    expect(MAX_TOOL_CALLS).toBeGreaterThan(0);
  });
});
