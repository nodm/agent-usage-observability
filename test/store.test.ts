import assert from "node:assert/strict";
import { chmodSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { openStore, upgrades, type SubagentRun, type ToolCall } from "../src/store/store.ts";
import { madeUpCall, seconds, temporaryDirectory } from "./helpers.ts";

const state = { size: 10, modifiedMs: 1_900_000_000_000, startTime: null };

async function store(t: TestContext) {
  const opened = await openStore(join(temporaryDirectory(t), "data"));
  t.after(() => opened.close());
  return opened;
}

test("saving the same calls twice adds nothing", async (t) => {
  const usage = await store(t);
  assert.equal(await usage.saveLog("a", [madeUpCall()], state), 1);
  assert.equal(await usage.saveLog("a", [madeUpCall()], state), 0);
  assert.equal(await usage.saveLog("b", [madeUpCall()], state), 0);
  assert.equal((await usage.monthlyTotals())[0]?.calls, 1);
});

test("unknown credits stay unknown", async (t) => {
  const usage = await store(t);
  await usage.saveLog("a", [madeUpCall({ nanoAiu: null })], state);
  const [totals] = await usage.monthlyTotals();
  assert.equal(totals?.credits, null);
  assert.equal(totals?.callsWithUnknownCredits, 1);
});

test("the read state is saved with the calls and dropped without one", async (t) => {
  const usage = await store(t);
  assert.equal(await usage.logState("a"), undefined);
  await usage.saveLog("a", [], state);
  assert.deepEqual(await usage.logState("a"), state);
  await usage.saveLog("a", [], undefined);
  assert.equal(await usage.logState("a"), undefined);
});

test("a log is saved completely or not at all", async (t) => {
  const usage = await store(t);
  const broken = madeUpCall({ id: "request:made-up-2", model: null as unknown as string });
  await assert.rejects(usage.saveLog("a", [madeUpCall(), broken], state));
  assert.deepEqual(await usage.monthlyTotals(), []);
  assert.equal(await usage.logState("a"), undefined);
});

test("records survive closing the store", async (t) => {
  const directory = temporaryDirectory(t);
  const first = await openStore(directory);
  await first.saveLog("a", [madeUpCall()], state);
  await first.close();
  const second = await openStore(directory);
  t.after(() => second.close());
  assert.equal((await second.monthlyTotals())[0]?.calls, 1);
});

test("the database directory is readable by the owner only", async (t) => {
  const root = temporaryDirectory(t);
  const existing = join(root, "existing");
  mkdirSync(existing);
  chmodSync(existing, 0o755);
  for (const directory of [join(root, "new"), existing]) {
    const usage = await openStore(directory);
    await usage.close();
    assert.equal(statSync(directory).mode & 0o777, 0o700);
  }
});

test("totals are per month and source", async (t) => {
  const usage = await store(t);
  const call = (n: number, time: string, source: string, nanoAiu: number | null) =>
    madeUpCall({ id: `request:made-up-${n}`, time: seconds(time), source, nanoAiu });
  await usage.saveLog(
    "a",
    [
      call(1, "2030-03-10T12:00:00Z", "cli", 1_500_000_000),
      call(2, "2030-03-11T12:00:00Z", "cli", 500_000_000),
      call(3, "2030-03-12T12:00:00Z", "cli", null),
      call(4, "2030-03-12T12:00:00Z", "app", 250_000_000),
      call(5, "2030-04-02T12:00:00Z", "app", 1_000_000_000),
    ],
    state,
  );
  const tokens = (calls: number) => ({
    calls,
    inputTokens: 100 * calls,
    outputTokens: 20 * calls,
    cacheReadTokens: 60 * calls,
    cacheWriteTokens: 30 * calls,
  });
  assert.deepEqual(await usage.monthlyTotals(), [
    { month: "2030-03", source: "app", ...tokens(1), credits: 0.25, callsWithUnknownCredits: 0 },
    { month: "2030-03", source: "cli", ...tokens(3), credits: 2, callsWithUnknownCredits: 1 },
    { month: "2030-04", source: "app", ...tokens(1), credits: 1, callsWithUnknownCredits: 0 },
  ]);
});

test("months are UTC months whatever the time zone", async (t) => {
  const before = process.env.TZ;
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
  for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
    process.env.TZ = zone;
    const usage = await store(t);
    await usage.saveLog(
      "a",
      [
        madeUpCall({ id: "request:late", time: seconds("2030-03-31T23:59:59Z") }),
        madeUpCall({ id: "request:early", time: seconds("2030-04-01T00:00:00Z") }),
      ],
      state,
    );
    assert.deepEqual(
      (await usage.monthlyTotals()).map((row) => [row.month, row.calls]),
      [["2030-03", 1], ["2030-04", 1]],
    );
  }
});

// The schema as version 1 made it, to upgrade from.
function version1Database(directory: string): void {
  const db = new DatabaseSync(join(directory, "usage.db"));
  db.exec(`
    CREATE TABLE model_call (
      id TEXT PRIMARY KEY, request_id TEXT, time BIGINT NOT NULL, source TEXT NOT NULL,
      session TEXT NOT NULL, agent TEXT, kind TEXT NOT NULL, model TEXT NOT NULL,
      input_tokens BIGINT NOT NULL, output_tokens BIGINT NOT NULL,
      cache_read_tokens BIGINT NOT NULL, cache_write_tokens BIGINT NOT NULL,
      reasoning_tokens BIGINT, duration_ms BIGINT NOT NULL, nano_aiu BIGINT
    );
    CREATE TABLE log_file (
      path TEXT PRIMARY KEY, size BIGINT NOT NULL, modified_ms BIGINT NOT NULL, start_time BIGINT
    );
    CREATE VIEW usage_call AS
      SELECT *, strftime('%Y-%m', time, 'unixepoch') AS month, nano_aiu / 1e9 AS credits FROM model_call;
    INSERT INTO model_call VALUES ('request:made-up-1', 'made-up-1', ${seconds("2030-03-10T12:00:00Z")}, 'cli',
      'made-up-session', NULL, 'call', 'made-up-model', 100, 20, 60, 30, 5, 900, 1500000000);
    INSERT INTO log_file VALUES ('a', 10, 1900000000000, NULL);
    PRAGMA user_version = 1;
  `);
  db.close();
}

test("a database from version 1 is upgraded and keeps its records", async (t) => {
  const directory = temporaryDirectory(t);
  version1Database(directory);
  // Twice: the second time it is already up to date.
  for (const time of [1, 2]) {
    const usage = await openStore(directory);
    const [totals, ...rest] = await usage.monthlyTotals();
    assert.deepEqual(rest, [], `open ${time}`);
    assert.equal(totals?.month, "2030-03");
    assert.equal(totals?.calls, 1);
    assert.equal(totals?.credits, 1.5);
    // Forgotten, so that every log is read again.
    assert.equal(await usage.logState("a"), undefined);
    assert.equal((await usage.budgetStatus()).budgetCredits, null);
    await usage.close();
  }
});

const thisMonthStart = (): number => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000;
};

const call = (n: number, time: number, credits: number | null) =>
  madeUpCall({ id: `request:made-up-${n}`, time, nanoAiu: credits === null ? null : credits * 1e9 });

test("the budget can be set, changed and removed", async (t) => {
  const usage = await store(t);
  await usage.saveBudget(1000);
  await usage.saveBudget(2000);
  assert.equal((await usage.budgetStatus()).budgetCredits, 2000);
  await usage.saveBudget(null);
  const status = await usage.budgetStatus();
  assert.equal(status.budgetCredits, null);
  assert.equal(status.remainingCredits, null);
  assert.equal(status.percentUsed, null);
});

test("with no records nothing is used", async (t) => {
  const usage = await store(t);
  await usage.saveBudget(1000);
  assert.deepEqual(await usage.budgetStatus(), {
    usedCredits: 0,
    githubCredits: null,
    githubFetchedAt: null,
    githubCurrent: false,
    countedCredits: 0,
    budgetCredits: 1000,
    remainingCredits: 1000,
    percentUsed: 0,
    callsWithUnknownCredits: 0,
    newestCallTime: null,
  });
});

test("only the current UTC month counts against the budget", async (t) => {
  const usage = await store(t);
  const start = thisMonthStart();
  await usage.saveLog("a", [call(1, start - 1, 500), call(2, start, 700), call(3, start, null)], state);
  await usage.saveBudget(1000);
  assert.deepEqual(await usage.budgetStatus(), {
    usedCredits: 700,
    githubCredits: null,
    githubFetchedAt: null,
    githubCurrent: false,
    countedCredits: 700,
    budgetCredits: 1000,
    remainingCredits: 300,
    percentUsed: 70,
    callsWithUnknownCredits: 1,
    newestCallTime: start,
  });
});

test("usage over the budget leaves a negative remainder", async (t) => {
  const usage = await store(t);
  await usage.saveLog("a", [call(1, thisMonthStart(), 1500)], state);
  await usage.saveBudget(1000);
  const status = await usage.budgetStatus();
  assert.equal(status.percentUsed, 150);
  assert.equal(status.remainingCredits, -500);
});

function version2Database(directory: string): void {
  version1Database(directory);
  const db = new DatabaseSync(join(directory, "usage.db"));
  // The released step to version 2, which does not change.
  db.exec(`${upgrades[1]!}; INSERT INTO budget VALUES (1000); PRAGMA user_version = 2`);
  db.close();
}

test("a database from version 2 is upgraded and keeps its records and budget", async (t) => {
  const directory = temporaryDirectory(t);
  version2Database(directory);
  const usage = await openStore(directory);
  t.after(() => usage.close());
  assert.equal((await usage.monthlyTotals())[0]?.calls, 1);
  assert.equal((await usage.budgetStatus()).budgetCredits, 1000);
});

test("a log that an earlier version reads after the upgrade is still read again", async (t) => {
  const directory = temporaryDirectory(t);
  version2Database(directory);
  const usage = await openStore(directory);
  t.after(() => usage.close());
  // What a collector of the earlier version, still running, writes.
  const earlier = new DatabaseSync(join(directory, "usage.db"));
  earlier.exec("INSERT OR REPLACE INTO log_file VALUES ('a', 10, 1900000000000, NULL)");
  earlier.close();
  assert.equal(await usage.logState("a"), undefined);
});

const now = (): number => Math.floor(Date.now() / 1000);
const nextMonthStart = (): number => {
  const today = new Date();
  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1) / 1000;
};

// 700 credits in the logs, a budget of 1000 and a figure from GitHub.
async function withFigure(t: TestContext, figure: { fetchedAt: number; creditsUsed: number; resetsAt: number }) {
  const usage = await store(t);
  await usage.saveLog("a", [call(1, thisMonthStart(), 700)], state);
  await usage.saveBudget(1000);
  await usage.saveGithubUsage(figure);
  return usage.budgetStatus();
}

test("a current figure from GitHub is what counts", async (t) => {
  const fetchedAt = now();
  const status = await withFigure(t, { fetchedAt, creditsUsed: 900, resetsAt: nextMonthStart() });
  assert.equal(status.githubCurrent, true);
  assert.equal(status.githubCredits, 900);
  assert.equal(status.githubFetchedAt, fetchedAt);
  assert.equal(status.usedCredits, 700);
  assert.equal(status.countedCredits, 900);
  assert.equal(status.percentUsed, 90);
  assert.equal(status.remainingCredits, 100);
});

test("an old figure is shown and not counted", async (t) => {
  const status = await withFigure(t, { fetchedAt: now() - 11 * 60, creditsUsed: 900, resetsAt: nextMonthStart() });
  assert.equal(status.githubCurrent, false);
  assert.equal(status.countedCredits, 700);
  assert.equal(status.percentUsed, 70);
});

test("a figure for a period that has ended is not this month's", async (t) => {
  for (const figure of [
    { fetchedAt: now(), creditsUsed: 900, resetsAt: thisMonthStart() },
    { fetchedAt: thisMonthStart() - 60, creditsUsed: 900, resetsAt: nextMonthStart() },
  ]) {
    const status = await withFigure(t, figure);
    assert.equal(status.githubCredits, null);
    assert.equal(status.githubCurrent, false);
    assert.equal(status.countedCredits, 700);
  }
});

test("a new figure replaces the earlier one", async (t) => {
  const usage = await store(t);
  const figure = { fetchedAt: now(), creditsUsed: 1, resetsAt: nextMonthStart() };
  await usage.saveGithubUsage(figure);
  await usage.saveGithubUsage({ ...figure, creditsUsed: 2 });
  assert.equal((await usage.budgetStatus()).githubCredits, 2);
});

const toolCall = (overrides: Partial<ToolCall> = {}): ToolCall => ({
  id: "made-up-call",
  source: "cli",
  session: "made-up-session",
  agent: null,
  startedMs: 1_900_000_000_500,
  endedMs: null,
  tool: "made-up-tool",
  mcpServer: null,
  outcome: null,
  waitMs: 0,
  ...overrides,
});

const subagentRun = (overrides: Partial<SubagentRun> = {}): SubagentRun => ({
  id: "made-up-spawn",
  source: "cli",
  session: "made-up-session",
  agent: "made-up-agent",
  startedMs: 1_900_000_000_500,
  endedMs: null,
  name: "made-up-name",
  model: null,
  outcome: null,
  durationMs: null,
  ...overrides,
});

test("a later end replaces a tool call or run, and an earlier one does not", async (t) => {
  const directory = temporaryDirectory(t);
  const usage = await openStore(directory);
  t.after(() => usage.close());
  const save = (endedMs: number | null, outcome: "ok" | "failed" | null) =>
    usage.saveLog("a", [], undefined, {
      tools: [toolCall({ endedMs, outcome })],
      subagents: [subagentRun({ endedMs, outcome, durationMs: endedMs === null ? null : 1 })],
    });
  const db = new DatabaseSync(join(directory, "usage.db"), { readOnly: true });
  t.after(() => db.close());
  const stored = () =>
    ["tool_call", "subagent_run"].map((table) =>
      db.prepare(`SELECT count(*) AS rows, max(outcome) AS outcome FROM ${table}`).get(),
    );
  const expected = (outcome: string | null) => [0, 1].map(() => Object.assign(Object.create(null), { rows: 1, outcome }));

  await save(null, null);
  assert.deepEqual(stored(), expected(null));
  await save(1_900_000_002_000, "failed");
  assert.deepEqual(stored(), expected("failed"));
  assert.deepEqual({ ...db.prepare("SELECT time, duration_ms FROM tool_call").get() }, { time: 1_900_000_000, duration_ms: 1500 });
  await save(null, null);
  await save(1_900_000_001_000, "ok");
  assert.deepEqual(stored(), expected("failed"));
  await save(1_900_000_003_000, "ok");
  assert.deepEqual(stored(), expected("ok"));
});
