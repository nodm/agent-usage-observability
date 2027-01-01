import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { collect } from "../src/collect.ts";
import { openStore } from "../src/store/store.ts";
import { seconds, sessionStart, temporaryDirectory, toolEnd, toolStart, usageRecord, writeLog } from "./helpers.ts";

async function setup(t: TestContext) {
  const directory = temporaryDirectory(t);
  const store = await openStore(temporaryDirectory(t));
  t.after(() => store.close());
  const sources = [{ name: "cli", directory, startTime: null }];
  return { directory, store, sources, run: (options?: { full?: boolean }) => collect(sources, store, options) };
}

const calls = async (store: Awaited<ReturnType<typeof setup>>["store"]) =>
  (await store.monthlyTotals()).reduce((sum, row) => sum + row.calls, 0);

test("an unchanged log is skipped unless everything is asked for", async (t) => {
  const { directory, run } = await setup(t);
  writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)]);
  assert.deepEqual(await run(), { added: 1, read: 1, unchanged: 0, problems: [] });
  assert.deepEqual(await run(), { added: 0, read: 0, unchanged: 1, problems: [] });
  assert.deepEqual(await run({ full: true }), { added: 0, read: 1, unchanged: 0, problems: [] });
});

test("a grown log adds only the new calls", async (t) => {
  const { directory, run } = await setup(t);
  const path = writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)]);
  await run();
  appendFileSync(path, JSON.stringify(usageRecord(2)) + "\n");
  assert.deepEqual(await run(), { added: 1, read: 1, unchanged: 0, problems: [] });
});

test("a changed start time makes a log be read again", async (t) => {
  const { directory, store, sources } = await setup(t);
  writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)]);
  await collect([{ ...sources[0]!, startTime: seconds("2031-01-01T00:00:00Z") }], store);
  assert.equal(await calls(store), 0);
  assert.equal((await collect(sources, store)).added, 1);
});

test("a log with a problem is read again", async (t) => {
  const { directory, run } = await setup(t);
  const path = writeLog(directory, "made-up-session", [sessionStart(), "{ not json", usageRecord(1)]);
  const problems = [`${path}:2: line cannot be parsed`];
  assert.deepEqual(await run(), { added: 1, read: 1, unchanged: 0, problems });
  assert.deepEqual(await run(), { added: 0, read: 1, unchanged: 0, problems });
});

test("a deleted session keeps its records", async (t) => {
  const { directory, store, run } = await setup(t);
  const path = writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)]);
  writeLog(directory, "made-up-kept", [sessionStart()]);
  await run();
  rmSync(dirname(path), { recursive: true });
  assert.deepEqual(await run(), { added: 0, read: 0, unchanged: 1, problems: [] });
  assert.equal(await calls(store), 1);
});

test("a session without a log is not a problem", async (t) => {
  const { directory, run } = await setup(t);
  const path = writeLog(directory, "made-up-session", []);
  rmSync(path);
  writeLog(directory, "made-up-other", [sessionStart()]);
  assert.deepEqual((await run()).problems, []);
});

test("a source without any session log is reported", async (t) => {
  const { directory, run } = await setup(t);
  const problems = [`source cli: ${directory} has no session logs`];
  mkdirSync(join(directory, "session-state"));
  assert.deepEqual((await run()).problems, problems);
  mkdirSync(join(directory, "session-state", "made-up-session"));
  assert.deepEqual((await run()).problems, problems);
  writeLog(directory, "made-up-session", [sessionStart()]);
  assert.deepEqual((await run()).problems, []);
});

test("a missing source is named and the others are collected", async (t) => {
  const { directory, store, sources } = await setup(t);
  writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)]);
  const missing = join(directory, "nowhere");
  const result = await collect([{ name: "gone", directory: missing, startTime: null }, ...sources], store);
  assert.equal(result.added, 1);
  assert.deepEqual(result.problems, [`source gone: ${missing} has no session-state directory`]);
});

test("nothing in a source directory changes", async (t) => {
  const { directory, run } = await setup(t);
  writeLog(directory, "made-up-session", [sessionStart(), usageRecord(1)], "{ half");
  writeLog(directory, "made-up-damaged", [sessionStart(2)]);
  const old = new Date("2030-01-01T00:00:00Z");
  const snapshot = () =>
    readdirSync(directory, { recursive: true, encoding: "utf8" }).sort().map((name) => {
      const path = join(directory, name);
      const info = statSync(path);
      return [name, info.mode, info.mtimeMs, info.isFile() ? readFileSync(path, "utf8") : ""];
    });
  for (const name of readdirSync(directory, { recursive: true, encoding: "utf8" })) utimesSync(join(directory, name), old, old);
  const before = snapshot();
  await run();
  await run({ full: true });
  assert.deepEqual(snapshot(), before);
});

test("a tool call that finishes later completes its record", async (t) => {
  const { directory, sources } = await setup(t);
  const data = temporaryDirectory(t);
  const store = await openStore(data);
  t.after(() => store.close());
  const path = writeLog(directory, "made-up-session", [sessionStart(), toolStart("made-up-call", 1)]);
  await collect(sources, store);
  appendFileSync(path, JSON.stringify(toolEnd("made-up-call", 3)) + "\n");
  await collect(sources, store);
  const db = new DatabaseSync(join(data, "usage.db"), { readOnly: true });
  t.after(() => db.close());
  assert.deepEqual(db.prepare("SELECT outcome, duration_ms FROM tool_call").all().map((row) => ({ ...row })), [
    { outcome: "ok", duration_ms: 2000 },
  ]);
});
