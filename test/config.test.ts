import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ConfigError, loadSources, locations } from "../src/config.ts";
import { seconds, temporaryDirectory } from "./helpers.ts";

function configFile(t: TestContext, content: unknown): string {
  const path = join(temporaryDirectory(t), "config.json");
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

const cliHome = [{ name: "cli", directory: "/made-up/home/.copilot", startTime: null }];

test("without a configuration file the Copilot CLI home is read", async (t) => {
  const missing = join(temporaryDirectory(t), "config.json");
  assert.deepEqual(await loadSources(missing, "/made-up/home"), cliHome);
  assert.deepEqual(await loadSources(configFile(t, {}), "/made-up/home"), cliHome);
});

test("sources have a name, a directory and an optional start time", async (t) => {
  const path = configFile(t, {
    sources: [
      { name: "cli", directory: "~/.copilot" },
      { name: "app", directory: "/made-up/app", startTime: "2030-03-10T12:00:00+02:00" },
    ],
  });
  assert.deepEqual(await loadSources(path, "/made-up/home"), [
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
    await assert.rejects(loadSources(path), (error: Error) => {
      assert.ok(error instanceof ConfigError);
      assert.ok(error.message.startsWith(`${path}: `));
      assert.match(error.message, expected);
      return true;
    });
  }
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
