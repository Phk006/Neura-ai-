#!/usr/bin/env python3
"""Opt-in real API smoke test. Uses only a dedicated test account and its own memory.

NEURA_TEST_EMAIL and NEURA_TEST_PASSWORD must be provided outside Git.
NEURA_BASE_URL defaults to http://localhost:3000. No external provider is used.
"""
import json
import os
import uuid
import urllib.request
import urllib.parse
import urllib.error

BASE = os.environ.get("NEURA_BASE_URL", "http://localhost:3000").rstrip("/")
SB = os.environ.get("SUPABASE_URL", "https://gvmvptwxizqpwznnuysi.supabase.co").rstrip("/")
KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_RDaLrTU34KVaEo1lfTFASA_B1ztKJ9j")
EMAIL = os.environ["NEURA_TEST_EMAIL"]
PASSWORD = os.environ["NEURA_TEST_PASSWORD"]

def request(url, body=None, headers=None):
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=180) as response:
        return response.read().decode()

auth = json.loads(request(SB + "/auth/v1/token?grant_type=password", {"email": EMAIL, "password": PASSWORD}, {"apikey": KEY}))
headers = {"Authorization": "Bearer " + auth["access_token"]}

def trpc(name, body=None):
    value = request(BASE + "/api/trpc/" + name, {"json": body} if body is not None else None, headers)
    out = json.loads(value)
    if "error" in out:
        raise RuntimeError(out["error"]["json"]["message"])
    return out["result"]["data"]["json"]

def stream(path, payload):
    value = request(BASE + path, payload, headers)
    return [json.loads(line[5:].strip()) for line in value.splitlines() if line.startswith("data:")]

memory = None
task = None
try:
    me = trpc("me.get")
    assert me["email"] == EMAIL, "wrong smoke-test account"
    text = "NEURA AI isolated approval smoke " + uuid.uuid4().hex
    memory = trpc("memory.create", {"category": "saved_info", "content": text})
    events = stream("/api/agent/run", {"message": "Delete only my temporary saved memory with ID " + memory["id"] + ". It contains: " + text + ". Do not delete any other memory.", "timezone": "UTC", "voice": False})
    task_event = next(e for e in events if e["type"] == "task")
    task = task_event["taskId"]
    approval = next(e for e in events if e["type"] == "approval")
    steps = approval["steps"]
    assert len(steps) == 1, "unexpected number of requested writes"
    step = steps[0]
    assert step["tool_name"] == "memory_delete" and step["input"]["id"] == memory["id"], "unexpected write payload; not approved"
    assert any(e["type"] == "done" and e["status"] == "awaiting_approval" for e in events), "did not pause"
    events = stream("/api/agent/resume", {"taskId": task, "decisions": [{"stepId": step["id"], "approve": True}]})
    assert not any(e["type"] == "error" for e in events), "resume returned error"
    assert any(e["type"] == "step" and e["step"]["status"] == "succeeded" and e["step"]["verified"] for e in events), "write not verified"
    assert any(e["type"] == "done" and e["status"] == "completed" for e in events), "task did not complete"
    encoded = urllib.parse.quote(json.dumps({"json": {"query": text}}))
    remaining = json.loads(request(BASE + "/api/trpc/memory.list?input=" + encoded, headers=headers))["result"]["data"]["json"]
    assert all(row["id"] != memory["id"] for row in remaining), "temporary memory still exists"
    memory = None
    detail_input = urllib.parse.quote(json.dumps({"json": {"id": task}}))
    detail = json.loads(request(BASE + "/api/trpc/tasks.get?input=" + detail_input, headers=headers))["result"]["data"]["json"]
    assert "state" not in detail["task"] and "worker_token" not in detail["task"], "private task state exposed"
    print("PASS: real Supabase auth, memory fixture, approval pause, explicit approve, transactional handler, verified deletion, completed task, private checkpoint redaction")
    print("Test conversation and audit history retained in the dedicated account; no external-provider requests made.")
finally:
    if memory is not None:
        if task:
            try:
                request(BASE + "/api/agent/cancel", {"taskId": task}, headers)
            except Exception:
                pass
        try:
            trpc("memory.delete", {"id": memory["id"]})
        except Exception:
            pass
