import assert from "node:assert/strict";
import { chmodSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { openStore } from "../src/store/store.ts";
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
