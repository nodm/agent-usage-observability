import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { openStore } from "../src/store/store.ts";
import { sessionStart, temporaryDirectory, usageRecord, writeLog } from "./helpers.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

function setup(t: TestContext) {
  const home = temporaryDirectory(t);
  const env = { PATH: process.env.PATH, HOME: home };
  const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { env, encoding: "utf8" });
  const data = join(home, ".local", "share", "agent-usage-observability");
  const configure = (content: string) => {
    mkdirSync(join(home, ".config", "agent-usage-observability"), { recursive: true });
    writeFileSync(join(home, ".config", "agent-usage-observability", "config.json"), content);
  };
  const budget = async () => {
    const store = await openStore(data);
    const { budgetCredits } = await store.budgetStatus();
    await store.close();
    return budgetCredits;
  };
  return { home, env, data, run, configure, budget, cliHome: join(home, ".copilot") };
}

test("collect stores the usage and totals shows it", (t) => {
  const { cliHome, run } = setup(t);
  writeLog(cliHome, "made-up-session", [
    sessionStart(),
    usageRecord(1),
    usageRecord(2, { copilotUsage: undefined }),
    usageRecord(3, {}, "2030-04-01T00:00:00Z"),
  ]);
  const collected = run("collect");
  assert.equal(collected.status, 0, collected.stderr);
  assert.match(collected.stdout, /^Added 3 calls\. Read 1 logs, 0 unchanged/);
  assert.match(run("collect", "--full").stdout, /^Added 0 calls\. Read 1 logs/);

  const totals = run("totals");
  assert.equal(totals.status, 0, totals.stderr);
  assert.match(totals.stdout, /2030-03 +cli +2 +200 +40 +120 +60 +1\.50 \(1 call not included\)/);
  assert.match(totals.stdout, /2030-03 +total +2 /);
  assert.match(totals.stdout, /2030-04 +cli +1 +100 +20 +60 +30 +1\.50\n/);
  assert.match(totals.stdout, /2030-04 +total +1 /);
});

test("totals says so when there are no records", (t) => {
  const { run } = setup(t);
  const totals = run("totals");
  assert.equal(totals.status, 0, totals.stderr);
  assert.equal(totals.stdout, "There are no usage records yet.\n");
});

test("collect fails when something cannot be read", (t) => {
  const { cliHome, run } = setup(t);
  assert.match(run("collect").stderr, /source cli: .* has no session-state directory/);
  writeLog(cliHome, "made-up-session", [sessionStart(), "{ not json", usageRecord(1)]);
  const collected = run("collect");
  assert.equal(collected.status, 1);
  assert.match(collected.stderr, /events\.jsonl:2: line cannot be parsed/);
  assert.match(collected.stdout, /Added 1 calls/);
});

test("collect saves the budget, and removes it with the setting", async (t) => {
  const { cliHome, run, configure, budget } = setup(t);
  writeLog(cliHome, "made-up-session", [sessionStart()]);
  configure('{ "monthlyCreditBudget": 1000 }');
  assert.equal(run("collect").status, 0);
  assert.equal(await budget(), 1000);
  configure("{}");
  assert.equal(run("collect").status, 0);
  assert.equal(await budget(), null);
});

test("collect --every saves the budget when it starts", { timeout: 20_000 }, async (t) => {
  const { env, cliHome, configure, budget } = setup(t);
  writeLog(cliHome, "made-up-session", [sessionStart()]);
  configure('{ "monthlyCreditBudget": 1000 }');
  const child = spawn(process.execPath, [CLI, "collect", "--every", "1h"], { env });
  t.after(() => child.kill("SIGKILL"));
  await new Promise((resolve) => child.stdout.once("data", resolve));
  assert.equal(await budget(), 1000);
});

test("a wrong configuration stores nothing", (t) => {
  const { data, run, configure } = setup(t);
  configure("{ not json");
  const collected = run("collect");
  assert.equal(collected.status, 1);
  assert.match(collected.stderr, /^Configuration: .*config\.json: not valid JSON/);
  assert.equal(existsSync(data), false);
});

test("a wrong command shows the usage", (t) => {
  const { run } = setup(t);
  for (const args of [[], ["made-up"], ["totals", "--full"], ["collect", "--every", "5"], ["collect", "--no"]]) {
    const result = run(...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /Usage:/);
  }
});

test("collect --every repeats, survives a failed pass and stops", { timeout: 20_000 }, async (t) => {
  const { env, cliHome, run } = setup(t);
  writeLog(cliHome, "made-up-session", [sessionStart()]);
  const child = spawn(process.execPath, [CLI, "collect", "--every", "50ms"], { env });
  t.after(() => child.kill("SIGKILL"));
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
  const seen = async (pattern: RegExp) => {
    output = "";
    while (!pattern.test(output)) await new Promise((resolve) => setTimeout(resolve, 10));
  };

  await seen(/Added 0 calls[^]*Added 0 calls/);
  renameSync(join(cliHome, "session-state"), join(cliHome, "moved"));
  await seen(/has no session-state directory/);
  renameSync(join(cliHome, "moved"), join(cliHome, "session-state"));
  writeLog(cliHome, "made-up-other", [sessionStart(), usageRecord(1)]);
  await seen(/Added 1 calls/);

  const exit = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal })));
  child.kill("SIGTERM");
  assert.deepEqual(await exit, { code: 0, signal: null });
  assert.match(run("totals").stdout, /cli +1 /);
});

test("collect --every does not wait for the interval to stop", { timeout: 20_000 }, async (t) => {
  const { env, cliHome } = setup(t);
  writeLog(cliHome, "made-up-session", [sessionStart()]);
  const child = spawn(process.execPath, [CLI, "collect", "--every", "1h"], { env });
  t.after(() => child.kill("SIGKILL"));
  await new Promise((resolve) => child.stdout.once("data", resolve));
  const exit = new Promise((resolve) => child.on("exit", resolve));
  child.kill("SIGTERM");
  assert.equal(await exit, 0);
});

test("collect --every waits before it gives up on a wrong configuration", { timeout: 20_000 }, async (t) => {
  const { env, configure } = setup(t);
  configure("{ not json");
  const start = (interval: string) => {
    const child = spawn(process.execPath, [CLI, "collect", "--every", interval], { env });
    t.after(() => child.kill("SIGKILL"));
    const said = new Promise<string>((resolve) => child.stderr.once("data", (chunk) => resolve(String(chunk))));
    const exit = new Promise<number | null>((resolve) => child.on("exit", resolve));
    return { child, said, exit };
  };

  const short = start("500ms");
  assert.match(await short.said, /^Configuration: .*not valid JSON/);
  const reported = performance.now();
  assert.equal(await short.exit, 1);
  assert.ok(performance.now() - reported > 400);

  // Stopping does not wait for the interval.
  const long = start("1h");
  await long.said;
  long.child.kill("SIGTERM");
  assert.equal(await long.exit, 0);
});
