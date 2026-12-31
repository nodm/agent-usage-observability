import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ConfigError, loadConfig, locations } from "../src/config.ts";
import { seconds, temporaryDirectory } from "./helpers.ts";

function configFile(t: TestContext, content: unknown): string {
  const path = join(temporaryDirectory(t), "config.json");
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

const cliHome = [{ name: "cli", directory: "/made-up/home/.copilot", startTime: null }];

test("without a configuration file the Copilot CLI home is read", async (t) => {
  const missing = join(temporaryDirectory(t), "config.json");
  assert.deepEqual(await loadConfig(missing, "/made-up/home"), { sources: cliHome, monthlyCreditBudget: null, github: null });
  assert.deepEqual((await loadConfig(configFile(t, {}), "/made-up/home")).sources, cliHome);
});

test("sources have a name, a directory and an optional start time", async (t) => {
  const path = configFile(t, {
    sources: [
      { name: "cli", directory: "~/.copilot" },
      { name: "app", directory: "/made-up/app", startTime: "2030-03-10T12:00:00+02:00" },
    ],
  });
  assert.deepEqual((await loadConfig(path, "/made-up/home")).sources, [
    ...cliHome,
    { name: "app", directory: "/made-up/app", startTime: seconds("2030-03-10T10:00:00Z") },
  ]);
});

test("an invalid configuration says what is wrong", async (t) => {
  const source = { name: "cli", directory: "/made-up" };
  const cases: [unknown, RegExp][] = [
    ["{ not json", /not valid JSON/],
    [[], /must be an object/],
    [{ source: [] }, /unknown setting "source"/],
    [{ sources: [] }, /at least one source/],
    [{ sources: [{ ...source, name: "" }] }, /source 1 needs a name/],
    [{ sources: [{ name: "cli" }] }, /source 1 needs a directory/],
    [{ sources: [{ ...source, directory: "relative" }] }, /must be absolute/],
    [{ sources: [{ ...source, startTime: "2030-03-10T12:00:00" }] }, /startTime/],
    [{ sources: [{ ...source, startTime: "2030-13-10T12:00:00Z" }] }, /startTime/],
    [{ sources: [{ ...source, startTime: "2030-02-30T12:00:00Z" }] }, /startTime/],
    [{ sources: [{ ...source, startTime: "2031-02-29T12:00:00Z" }] }, /startTime/],
    [{ sources: [{ ...source, startTme: "x" }] }, /unknown setting "startTme"/],
    [{ sources: [source, source] }, /two sources are named "cli"/],
  ];
  for (const [content, expected] of cases) {
    const path = configFile(t, content);
    await assert.rejects(loadConfig(path), (error: Error) => {
      assert.ok(error instanceof ConfigError);
      assert.ok(error.message.startsWith(`${path}: `));
      assert.match(error.message, expected);
      return true;
    });
  }
});

test("the monthly budget is an optional number above zero", async (t) => {
  assert.equal((await loadConfig(configFile(t, { monthlyCreditBudget: 1000.5 }))).monthlyCreditBudget, 1000.5);
  assert.equal((await loadConfig(configFile(t, { sources: [{ name: "a", directory: "/a" }] }))).monthlyCreditBudget, null);
  const invalid = ["0", "-1", '"1000"', "null", "true", "1e400", "[1000]"];
  for (const value of invalid) {
    const path = configFile(t, `{ "monthlyCreditBudget": ${value} }`);
    await assert.rejects(loadConfig(path), /"monthlyCreditBudget" must be a number above zero/, value);
  }
});

test("GitHub is asked only for a named host and login", async (t) => {
  const github = { host: "example.ghe.com", login: "made-up_user" };
  assert.deepEqual((await loadConfig(configFile(t, { github }))).github, github);
  assert.equal((await loadConfig(configFile(t, {}))).github, null);
  const cases: [unknown, RegExp][] = [
    [{ login: "a" }, /needs a host name/],
    [{ ...github, host: "--verbose" }, /needs a host name/],
    [{ ...github, host: "https://example.ghe.com" }, /needs a host name/],
    [{ ...github, host: "example" }, /needs a host name/],
    [{ host: "github.com" }, /needs a login/],
    [{ ...github, login: "" }, /needs a login/],
    [{ ...github, token: "x" }, /unknown setting "token"/],
  ];
  for (const [value, expected] of cases) {
    await assert.rejects(loadConfig(configFile(t, { github: value })), expected, JSON.stringify(value));
  }
});

test("the example in the README is a valid configuration", async (t) => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const example = /```json\n(.*?)```/s.exec(readme)?.[1] ?? "";
  const config = await loadConfig(configFile(t, example));
  assert.equal(config.monthlyCreditBudget, 1000);
  assert.equal(config.github?.host, "example.ghe.com");
});

test("the files are in the user's configuration and data directories", () => {
  assert.deepEqual(locations({}, "/made-up/home"), {
    configFile: "/made-up/home/.config/agent-usage-observability/config.json",
    dataDirectory: "/made-up/home/.local/share/agent-usage-observability",
  });
  assert.deepEqual(locations({ XDG_CONFIG_HOME: "/c", XDG_DATA_HOME: "/d" }, "/made-up/home"), {
    configFile: "/c/agent-usage-observability/config.json",
    dataDirectory: "/d/agent-usage-observability",
  });
});
