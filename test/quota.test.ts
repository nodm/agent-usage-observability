// The quota command, against a made-up gh: the real one is never on the PATH.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { openStore } from "../src/store/store.ts";
import { temporaryDirectory } from "./helpers.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const nextMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toISOString();

// Made-up, in the shape of the answer, with details that must not be kept.
const answer = (overrides: Record<string, unknown> = {}) => ({
  login: "Made-Up-User",
  organization_login_list: ["made-up-private-organisation"],
  quota_reset_date_utc: nextMonth,
  quota_snapshots: { premium_interactions: { credits_used: 900 } },
  ...overrides,
});

function setup(t: TestContext) {
  const home = temporaryDirectory(t);
  const bin = join(home, "bin");
  mkdirSync(bin);
  const configDirectory = join(home, ".config", "agent-usage-observability");
  mkdirSync(configDirectory, { recursive: true });
  const configure = (content: object) => writeFileSync(join(configDirectory, "config.json"), JSON.stringify(content));
  configure({ github: { host: "example.ghe.com", login: "made-up-user" } });

  // Writes the made-up gh, which notes its arguments and environment.
  const gh = (stdout: string, stderr = "", status = 0) => {
    const script = `#!${process.execPath}
      require("node:fs").writeFileSync(${JSON.stringify(join(home, "asked.json"))},
        JSON.stringify({ args: process.argv.slice(2), debug: process.env.GH_DEBUG ?? null }));
      process.stdout.write(${JSON.stringify(stdout)});
      process.stderr.write(${JSON.stringify(stderr)});
      process.exitCode = ${status};`;
    writeFileSync(join(bin, "gh"), script);
    chmodSync(join(bin, "gh"), 0o755);
  };
  const env = { HOME: home, PATH: bin, GH_DEBUG: "api" };
  const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { env, encoding: "utf8" });
  const data = join(home, ".local", "share", "agent-usage-observability");
  const figure = async () => {
    const store = await openStore(data);
    const status = await store.budgetStatus();
    await store.close();
    return status.githubCredits;
  };
  const stored = () => readdirSync(data).map((file) => readFileSync(join(data, file), "latin1")).join("");
  const asked = () => JSON.parse(readFileSync(join(home, "asked.json"), "utf8")) as { args: string[]; debug: string | null };
  return { env, data, bin, configure, gh, run, figure, stored, asked };
}

test("quota saves GitHub's figure and nothing else of the answer", async (t) => {
  const { gh, run, figure, stored, asked } = setup(t);
  gh(JSON.stringify(answer()));
  const result = run("quota");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Saved GitHub's figure.\n");
  assert.equal(result.stderr, "");
  assert.equal(await figure(), 900);
  assert.deepEqual(asked(), { args: ["api", "--hostname", "example.ghe.com", "copilot_internal/user"], debug: null });
  assert.doesNotMatch(stored(), /made-up-private-organisation|Made-Up-User/);
});

test("a failed fetch keeps the earlier figure and prints nothing of the answer", async (t) => {
  const { gh, run, figure } = setup(t);
  gh(JSON.stringify(answer()));
  run("quota");
  const secret = "made-up-secret";
  const failures: [string, RegExp, string?, number?][] = [
    [JSON.stringify(answer({ login: secret })), /another login/],
    [`${secret} is not JSON`, /cannot be read/],
    [JSON.stringify(answer({ login: undefined, note: secret })), /no login/],
    [JSON.stringify(answer({ quota_snapshots: { note: secret } })), /no credits used/],
    [JSON.stringify(answer({ quota_reset_date_utc: secret })), /no reset date/],
    [`{"message":"${secret}"}`, /exit status 1: gh: Not Found \(HTTP 404\)\n$/, "gh: Not Found (HTTP 404)\n", 1],
  ];
  for (const [stdout, expected, stderr, status] of failures) {
    gh(stdout, stderr, status);
    const result = run("quota");
    assert.equal(result.status, 1, String(expected));
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(secret));
  }
  assert.equal(await figure(), 900);
});

test("without gh, quota says so", (t) => {
  const { run } = setup(t);
  assert.match(run("quota").stderr, /gh was not found/);
});

test("without the setting, nothing is asked of GitHub", (t) => {
  const { configure, gh, run, data, bin } = setup(t);
  configure({});
  gh(JSON.stringify(answer()));
  const result = run("quota");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Configuration: no "github" account is set in /);
  assert.equal(existsSync(join(bin, "..", "asked.json")), false);
  assert.equal(existsSync(data), false);
});

test("quota leaves the budget alone", async (t) => {
  const { configure, gh, run, data } = setup(t);
  const store = await openStore(data);
  await store.saveBudget(1000);
  await store.close();
  configure({ github: { host: "example.ghe.com", login: "made-up-user" } });
  gh(JSON.stringify(answer()));
  run("quota");
  const after = await openStore(data);
  t.after(() => after.close());
  assert.equal((await after.budgetStatus()).budgetCredits, 1000);
});

test("quota --every repeats, survives a failure and stops", { timeout: 20_000 }, async (t) => {
  const { env, gh } = setup(t);
  gh("", "made-up failure\n", 1);
  const child = spawn(process.execPath, [CLI, "quota", "--every", "50ms"], { env });
  t.after(() => child.kill("SIGKILL"));
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
  const seen = async (pattern: RegExp) => {
    output = "";
    while (!pattern.test(output)) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  await seen(/made-up failure/);
  gh(JSON.stringify(answer()));
  await seen(/Saved GitHub's figure/);
  const exit = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  assert.equal(await exit, 0);
});
