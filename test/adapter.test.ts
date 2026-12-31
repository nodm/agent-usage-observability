import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { listLogs, readLog, type Source } from "../src/adapters/copilot-logs/adapter.ts";
import { openStore } from "../src/store/store.ts";
import {
  compaction, seconds, sessionStart, temporaryDirectory, usage, usageRecord, writeLog,
} from "./helpers.ts";

const source = (directory: string, startTime: number | null = null): Source => ({ name: "cli", directory, startTime });

async function read(t: TestContext, events: (object | string)[], tail = "", startTime: number | null = null) {
  const directory = temporaryDirectory(t);
  const path = writeLog(directory, "made-up-session", events, tail);
  return readLog(path, source(directory, startTime));
}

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
  assert.deepEqual(await read(t, [sessionStart(), compaction(1, {})]), { calls: [], problems: [] });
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
  assert.deepEqual(await read(t, [], JSON.stringify(sessionStart()).slice(0, 10)), { calls: [], problems: [] });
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
