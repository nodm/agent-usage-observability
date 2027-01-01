import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { listLogs, readLog, type Source } from "../src/adapters/copilot-logs/adapter.ts";
import { openStore } from "../src/store/store.ts";
import {
  compaction, event, seconds, sessionStart, temporaryDirectory, toolEnd, toolStart, usage, usageRecord, writeLog,
} from "./helpers.ts";

const source = (directory: string, startTime: number | null = null): Source => ({ name: "cli", directory, startTime });

async function read(t: TestContext, events: (object | string)[], tail = "", startTime: number | null = null) {
  const directory = temporaryDirectory(t);
  const path = writeLog(directory, "made-up-session", events, tail);
  return readLog(path, source(directory, startTime));
}

const nothing = { calls: [], tools: [], subagents: [], problems: [] };

// Every model call is recorded

test("an ordinary call becomes one record with its tokens and credits", async (t) => {
  const { calls, problems } = await read(t, [sessionStart(), usageRecord(1)]);
  assert.deepEqual(problems, []);
  assert.deepEqual(calls, [
    {
      id: "request:made-up-request-1",
      requestId: "made-up-request-1",
      time: seconds("2030-03-10T12:00:00Z"),
      source: "cli",
      session: "made-up-session",
      agent: null,
      kind: "call",
      model: "made-up-model",
      inputTokens: 100,
      outputTokens: 20,
      cacheReadTokens: 60,
      cacheWriteTokens: 30,
      reasoningTokens: 5,
      durationMs: 900,
      nanoAiu: 1_500_000_000,
    },
  ]);
});

test("the agent of a sub-agent call is recorded", async (t) => {
  const { calls } = await read(t, [sessionStart(), { ...usageRecord(1), agentId: "made-up-agent" }]);
  assert.equal(calls[0]?.agent, "made-up-agent");
});

test("a compaction with usage becomes one record of kind compaction", async (t) => {
  const { calls, problems } = await read(t, [
    sessionStart(),
    compaction(1, { serviceRequestId: "made-up-compaction", compactionTokensUsed: usage({ reasoningTokens: undefined }) }),
    compaction(2),
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    calls.map((call) => [call.id, call.kind, call.reasoningTokens]),
    [["request:made-up-compaction", "compaction", null], ["event:made-up-event-2", "compaction", 5]],
  );
});

test("a compaction without usage is neither recorded nor an error", async (t) => {
  assert.deepEqual(await read(t, [sessionStart(), compaction(1, {})]), nothing);
});

test("credits that are not reported are unknown, not zero", async (t) => {
  const { calls, problems } = await read(t, [sessionStart(), usageRecord(1, { copilotUsage: undefined })]);
  assert.deepEqual(problems, []);
  assert.equal(calls[0]?.nanoAiu, null);
});

test("calls made before the start time are left out", async (t) => {
  const events = [
    sessionStart(),
    usageRecord(1, {}, "2030-03-10T11:59:59.999Z"),
    usageRecord(2, {}, "2030-03-10T12:00:00Z"),
  ];
  const { calls } = await read(t, events, "", seconds("2030-03-10T12:00:00Z"));
  assert.deepEqual(calls.map((call) => call.requestId), ["made-up-request-2"]);
});

// A call is stored once

test("a call held by two logs is stored once", async (t) => {
  const directory = temporaryDirectory(t);
  const events = [sessionStart(), usageRecord(1), compaction(2)];
  writeLog(directory, "made-up-original", events);
  writeLog(directory, "made-up-copy", events);
  const store = await openStore(temporaryDirectory(t));
  t.after(() => store.close());
  let added = 0;
  for (const path of await listLogs(directory)) {
    added += await store.saveLog(path, (await readLog(path, source(directory))).calls, undefined);
  }
  assert.equal(added, 2);
});

// Unreadable input is reported

test("a log of another format version is reported and gives no records", async (t) => {
  for (const first of [sessionStart(2), { type: "made-up" }, "not json", "null"]) {
    const { calls, problems } = await read(t, [first, usageRecord(1)]);
    assert.deepEqual(calls, []);
    assert.deepEqual(problems, [{ line: 1, reason: "unsupported format: no session start of version 1" }]);
  }
});

test("damaged lines and missing fields are reported and the rest is read", async (t) => {
  const { calls, problems } = await read(t, [
    sessionStart(),
    "{ not json",
    usageRecord(1, { inputTokens: undefined, model: 7 }),
    { ...usageRecord(2), data: {} },
    { ...usageRecord(3), timestamp: "made-up" },
    "",
    "[]",
    usageRecord(4),
  ]);
  assert.deepEqual(calls.map((call) => call.requestId), ["made-up-request-4"]);
  assert.deepEqual(problems, [
    { line: 2, reason: "line cannot be parsed" },
    { line: 3, reason: "usage event without model, inputTokens" },
    { line: 4, reason: "usage record without usage" },
    { line: 5, reason: "usage event without timestamp" },
  ]);
});

test("a line that is still being written is left without an error", async (t) => {
  const half = JSON.stringify(usageRecord(2)).slice(0, 40);
  const { calls, problems } = await read(t, [sessionStart(), usageRecord(1)], half);
  assert.equal(calls.length, 1);
  assert.deepEqual(problems, []);
  assert.deepEqual(await read(t, [], JSON.stringify(sessionStart()).slice(0, 10)), nothing);
});

test("lines longer than a read buffer stay whole", async (t) => {
  const long = { type: "made-up", data: { text: "é".repeat(200_000) } };
  const { calls, problems } = await read(t, [sessionStart(), long, usageRecord(1)]);
  assert.equal(calls.length, 1);
  assert.deepEqual(problems, []);
});

// Conversation content stays in the logs

test("no other text from a log is in the records or the messages", async (t) => {
  const secret = "MADE-UP-SECRET";
  const { calls, problems } = await read(t, [
    { ...sessionStart(), data: { version: 1, context: secret } },
    { type: "user.message", data: { content: secret } },
    `{"type":"user.message","data":{"content":"${secret}`,
    usageRecord(1, { prompt: secret, copilotUsage: { totalNanoAiu: secret } }),
    usageRecord(2, { model: undefined, response: secret }),
    compaction(3, { summaryContent: secret, compactionTokensUsed: usage({ inputTokens: secret }) }),
  ]);
  assert.equal(calls.length, 1);
  assert.equal(problems.length, 3);
  assert.doesNotMatch(JSON.stringify([calls, problems]), /SECRET/);
});

// Every tool call is recorded

const ms = (second: number): number => Date.UTC(2030, 2, 10, 12, 0, second);

const toolCall = {
  id: "made-up-call",
  source: "cli",
  session: "made-up-session",
  agent: null,
  startedMs: ms(1),
  endedMs: ms(5),
  tool: "made-up-tool",
  mcpServer: null,
  outcome: "ok",
  waitMs: 0,
};

test("a finished tool call becomes one record", async (t) => {
  const { tools, problems } = await read(t, [
    sessionStart(),
    toolStart("made-up-call", 1, { mcpServerName: "made-up-server" }, "made-up-agent"),
    toolEnd("made-up-call", 5),
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(tools, [{ ...toolCall, agent: "made-up-agent", mcpServer: "made-up-server" }]);
});

test("the outcome of a tool call is one of a few words", async (t) => {
  for (const [code, outcome] of [["denied", "denied"], ["rejected", "rejected"], ["failure", "failed"], ["MADE-UP", "failed"]]) {
    const { tools } = await read(t, [
      sessionStart(),
      toolStart("made-up-call", 1),
      toolEnd("made-up-call", 5, { success: false, error: { code, message: "made-up" } }),
    ]);
    assert.equal(tools[0]?.outcome, outcome);
  }
});

test("an unfinished tool call has no outcome, and an end without a start is ignored", async (t) => {
  const { tools, problems } = await read(t, [sessionStart(), toolStart("made-up-call", 1), toolEnd("made-up-other", 5)]);
  assert.deepEqual(problems, []);
  assert.deepEqual(tools, [{ ...toolCall, endedMs: null, outcome: null }]);
});

test("tool calls made before the start time are left out", async (t) => {
  const events = [sessionStart(), toolStart("made-up-early", 1), toolStart("made-up-late", 3)];
  const { tools } = await read(t, events, "", seconds("2030-03-10T12:00:02Z"));
  assert.deepEqual(tools.map((call) => call.id), ["made-up-late"]);
});

// Permission waiting is recorded apart

const asked = (request: string, second: number, call?: string) =>
  event("permission.requested", second, { requestId: request, permissionRequest: { toolCallId: call } });
const answered = (request: string, second: number, call?: string) =>
  event("permission.completed", second, { requestId: request, toolCallId: call });

test("waiting for permission is the part of each request inside the call", async (t) => {
  const { tools, problems } = await read(t, [
    sessionStart(),
    asked("made-up-1", 8, "made-up-call"),
    toolStart("made-up-call", 10),
    // Asked before the call started: only the part from 10 counts.
    answered("made-up-1", 13, "made-up-call"),
    // Only the request names the call.
    asked("made-up-2", 14, "made-up-call"),
    answered("made-up-2", 16),
    // No tool call at all.
    asked("made-up-3", 16),
    answered("made-up-3", 19),
    toolEnd("made-up-call", 20),
    toolStart("made-up-quiet", 21),
    toolEnd("made-up-quiet", 22),
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(tools.map((call) => call.waitMs), [5000, 0]);
});

// Every sub-agent run is recorded

const started = (second: number, data: Record<string, unknown> = {}) =>
  event("subagent.started", second, { toolCallId: "made-up-spawn", agentName: "made-up-name", ...data }, "made-up-agent");
const ended = (second: number, data: Record<string, unknown> = {}, type = "completed") =>
  event(`subagent.${type}`, second, { toolCallId: "made-up-spawn", ...data }, "made-up-agent");

const run = {
  id: "made-up-spawn",
  source: "cli",
  session: "made-up-session",
  agent: "made-up-agent",
  startedMs: ms(1),
  endedMs: ms(9),
  name: "made-up-name",
  model: "made-up-model",
  outcome: "ok",
  durationMs: 7000,
};

test("a finished sub-agent run becomes one record, under the agent of its events", async (t) => {
  const { subagents, problems } = await read(t, [
    sessionStart(),
    started(1),
    ended(9, { durationMs: 7000, model: "made-up-model" }),
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(subagents, [run]);
});

test("a run that ends twice takes the later end", async (t) => {
  const { subagents } = await read(t, [
    sessionStart(),
    started(1, { model: "made-up-model" }),
    ended(5, { durationMs: 3000 }),
    ended(9, { durationMs: 7000 }),
  ]);
  assert.deepEqual(subagents, [run]);
});

test("a run can fail, be cancelled, be unfinished or lack a duration", async (t) => {
  const outcome = async (...events: object[]) => {
    const { subagents } = await read(t, [sessionStart(), started(1), ...events]);
    return [subagents[0]?.outcome, subagents[0]?.durationMs];
  };
  assert.deepEqual(await outcome(ended(9, { error: "made-up" }, "failed")), ["failed", 8000]);
  assert.deepEqual(await outcome(ended(9, { cancelled: true })), ["cancelled", 8000]);
  assert.deepEqual(await outcome(), [null, null]);
});

// Tool and sub-agent records hold no content

test("events with missing fields are reported", async (t) => {
  const { tools, subagents, problems } = await read(t, [
    sessionStart(),
    event("tool.execution_start", 1, {}),
    event("tool.execution_complete", 2, { toolCallId: "made-up-call" }),
    event("permission.requested", 3, {}),
    event("subagent.started", 4, { toolCallId: "made-up-spawn" }),
    event("subagent.completed", 5, {}),
  ]);
  assert.deepEqual([tools, subagents], [[], []]);
  assert.deepEqual(problems, [
    { line: 2, reason: "tool event without toolCallId, toolName" },
    { line: 3, reason: "tool event without success" },
    { line: 4, reason: "permission event without requestId" },
    { line: 5, reason: "sub-agent event without agentName, agentId" },
    { line: 6, reason: "sub-agent event without toolCallId" },
  ]);
});

test("no content of tool, permission or sub-agent events is kept", async (t) => {
  const secret = "MADE-UP-SECRET";
  const records = await read(t, [
    sessionStart(),
    toolStart("made-up-call", 1, { arguments: { command: secret }, toolTitle: secret }),
    event("permission.requested", 2, { requestId: "made-up-1", permissionRequest: { toolCallId: "made-up-call", intention: secret } }),
    event("permission.completed", 3, { requestId: "made-up-1", result: { feedback: secret } }),
    toolEnd("made-up-call", 4, { success: false, result: secret, error: { code: secret, message: secret } }),
    started(5, { agentDescription: secret }),
    ended(6, { error: secret }, "failed"),
    toolStart("made-up-second", 7, { toolName: undefined, arguments: secret }),
  ]);
  assert.equal(records.tools.length, 1);
  assert.equal(records.subagents.length, 1);
  assert.equal(records.problems.length, 1);
  assert.doesNotMatch(JSON.stringify(records), /SECRET/);
});
