// The queries in the Grafana files run against the database the store makes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { openStore } from "../src/store/store.ts";
import type { SubagentRun, ToolCall } from "../src/store/store.ts";
import { madeUpCall, temporaryDirectory } from "./helpers.ts";

type Panel = { title: string; targets?: { rawQueryText: string }[] };

const dashboard = JSON.parse(
  readFileSync(new URL("../grafana/provisioning/dashboards/copilot-credits.json", import.meta.url), "utf8"),
) as { panels: Panel[] };

const now = new Date();
const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000;

const alerting = readFileSync(new URL("../grafana/provisioning/alerting/budget.yaml", import.meta.url), "utf8");
const ruleQueries = [...alerting.matchAll(/queryText: &\w+ (.+)$/gm)].map((match) => match[1]!);

// Runs every panel's query and returns the rows by panel title, and each
// alert rule's query under "rules".
async function panels(t: TestContext, budget: number | null, withCalls: boolean, github?: number) {
  const directory = temporaryDirectory(t);
  const store = await openStore(directory);
  await store.saveBudget(budget);
  if (github !== undefined) {
    const resetsAt = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) / 1000;
    await store.saveGithubUsage({ fetchedAt: Math.floor(Date.now() / 1000), creditsUsed: github, resetsAt });
  }
  if (withCalls) {
    const call = (n: number, overrides: Parameters<typeof madeUpCall>[0]) =>
      madeUpCall({ id: `request:made-up-${n}`, time: monthStart, ...overrides });
    await store.saveLog(
      "a",
      [
        call(1, { time: monthStart - 1, model: "made-up-old", nanoAiu: 900e9 }),
        call(2, { model: "made-up-large", nanoAiu: 1200e9, inputTokens: 2_500_000 }),
        call(3, { model: "made-up-small", source: "app", nanoAiu: 300e9 }),
        call(4, { model: "made-up-small", source: "app", nanoAiu: null }),
      ],
      undefined,
    );
  }
  await store.close();
  const db = new DatabaseSync(join(directory, "usage.db"), { readOnly: true });
  t.after(() => db.close());
  const rows = (sql: string) => db.prepare(sql).all().map((row) => ({ ...row }));
  return {
    ...Object.fromEntries(
      dashboard.panels.flatMap(({ title, targets }) =>
        (targets ?? []).map(({ rawQueryText }) => [title, rows(rawQueryText)]),
      ),
    ),
    rules: ruleQueries.map(rows),
  } as Record<string, unknown[]>;
}

test("the panels show the current month against the budget", async (t) => {
  const shown = await panels(t, 1000, true);
  assert.deepEqual(shown["Budget used (this month)"], [{ percent_used: 150 }]);
  assert.deepEqual(shown["Credits in logs (this month)"], [{ used_credits: 1500 }]);
  assert.deepEqual(shown["Credits remaining (this month)"], [{ remaining_credits: -500 }]);
  assert.deepEqual(shown["Credits per day of this month (UTC)"], [{ day: "01", "AI credits": 1500 }]);
  assert.deepEqual(shown["Credits by model (this month)"], [
    { model: "made-up-large", "AI credits": 1200 },
    { model: "made-up-small", "AI credits": 300 },
  ]);
  assert.deepEqual(shown["Credits by source (this month)"], [
    { source: "cli", "AI credits": 1200 },
    { source: "app", "AI credits": 300 },
  ]);
  assert.deepEqual(shown["Usage by model (this month)"]?.[1], {
    Model: "made-up-small",
    Calls: 2,
    "AI credits": 300,
    "Calls without credits": 1,
    "Input, M": 0.0002,
    "Cache read, M": 0.00012,
    "Cache write, M": 0.00006,
    "Output, M": 0.00004,
  });
  // Tokens are in millions.
  assert.equal((shown["Usage by model (this month)"]?.[0] as Record<string, unknown>)["Input, M"], 2.5);
  assert.deepEqual(shown["Calls with unknown credits (this month)"], [{ calls_with_unknown_credits: 1 }]);
  assert.deepEqual(shown["Newest recorded call (UTC)"], [{ newest_call: monthStart * 1000 }]);
});

test("the panels work with no records and no budget", async (t) => {
  const shown = await panels(t, null, false);
  assert.deepEqual(shown["Budget used (this month)"], [{ percent_used: null }]);
  assert.deepEqual(shown["Credits in logs (this month)"], [{ used_credits: 0 }]);
  assert.deepEqual(shown["Credits remaining (this month)"], [{ remaining_credits: null }]);
  assert.deepEqual(shown["Credits per day of this month (UTC)"], []);
  assert.deepEqual(shown["Usage by model (this month)"], []);
  assert.deepEqual(shown["Newest recorded call (UTC)"], [{ newest_call: null }]);
});

test("the alert rules get the percentage, or no row without a budget", async (t) => {
  assert.equal(ruleQueries.length, 2);
  assert.deepEqual((await panels(t, 1000, true)).rules, [[{ percent_used: 150 }], [{ percent_used: 150 }]]);
  assert.deepEqual((await panels(t, null, true)).rules, [[], []]);
  assert.deepEqual((await panels(t, 1000, false)).rules, [[{ percent_used: 0 }], [{ percent_used: 0 }]]);
});

test("GitHub's figure is shown, and counted against the budget", async (t) => {
  const shown = await panels(t, 2000, true, 1800);
  assert.deepEqual(shown["GitHub's figure (this month)"], [{ github_credits: 1800 }]);
  assert.deepEqual(shown["GitHub minus session logs"], [{ difference: 300 }]);
  assert.deepEqual(shown["Counted against the budget"], [{ counted: "GitHub" }]);
  assert.deepEqual(shown["Budget used (this month)"], [{ percent_used: 90 }]);
  assert.deepEqual(shown["Credits remaining (this month)"], [{ remaining_credits: 200 }]);
  assert.deepEqual(shown["Credits in logs (this month)"], [{ used_credits: 1500 }]);
  assert.deepEqual(shown.rules, [[{ percent_used: 90 }], [{ percent_used: 90 }]]);
});

test("without a figure from GitHub the session logs are counted", async (t) => {
  const shown = await panels(t, 2000, true);
  assert.deepEqual(shown["GitHub's figure (this month)"], [{ github_credits: null }]);
  assert.deepEqual(shown["Fetched from GitHub (UTC)"], [{ fetched: null }]);
  assert.deepEqual(shown["Counted against the budget"], [{ counted: "Session logs" }]);
  assert.deepEqual(shown["Budget used (this month)"], [{ percent_used: 75 }]);
});

const toolsDashboard = JSON.parse(
  readFileSync(new URL("../grafana/provisioning/dashboards/copilot-tools.json", import.meta.url), "utf8"),
) as { panels: Panel[] };

// Runs every panel of the tools dashboard against what is given.
async function toolPanels(
  t: TestContext,
  calls: Parameters<typeof madeUpCall>[0][] = [],
  tools: Partial<ToolCall>[] = [],
  subagents: Partial<SubagentRun>[] = [],
) {
  const directory = temporaryDirectory(t);
  const store = await openStore(directory);
  const startedMs = monthStart * 1000;
  const common = { source: "cli", session: "made-up-session", startedMs, endedMs: startedMs + 1000, outcome: "ok" as const };
  await store.saveLog(
    "a",
    calls.map((call, n) => madeUpCall({ id: `request:made-up-${n}`, time: monthStart, ...call })),
    undefined,
    {
      tools: tools.map((tool, n) => ({
        ...common, id: `made-up-call-${n}`, agent: null, tool: "made-up-tool", mcpServer: null, waitMs: 0, ...tool,
      })),
      subagents: subagents.map((run, n) => ({
        ...common, id: `made-up-spawn-${n}`, agent: `made-up-agent-${n}`, name: "made-up-name", model: null,
        durationMs: 60_000, ...run,
      })),
    },
  );
  await store.close();
  const db = new DatabaseSync(join(directory, "usage.db"), { readOnly: true });
  t.after(() => db.close());
  return Object.fromEntries(
    toolsDashboard.panels.map(({ title, targets }) => [
      title,
      db.prepare(targets![0]!.rawQueryText).all().map((row) => ({ ...row })),
    ]),
  );
}

const lastMonth = { startedMs: monthStart * 1000 - 1000 };

test("tools and MCP servers are shown with calls, failures and running time", async (t) => {
  const startedMs = monthStart * 1000;
  const server = { tool: "made-up-server-tool", mcpServer: "made-up-server" };
  const shown = await toolPanels(t, [], [
    { endedMs: startedMs + 90_000, waitMs: 30_000 },
    { outcome: "failed", endedMs: startedMs + 60_000 },
    { outcome: "denied" },
    { outcome: null, endedMs: null },
    { ...server, outcome: "rejected" },
    { ...lastMonth },
  ]);
  const builtIn = { Calls: 4, Failed: 1, "Denied or rejected": 1, "Running, min": 121 / 60, "Average, s": 121 / 3 };
  const mcp = { Calls: 1, Failed: 0, "Denied or rejected": 1, "Running, min": 1 / 60, "Average, s": 1 };
  assert.deepEqual(shown["Tool calls (this month)"], [
    { Tool: "made-up-tool", Source: "cli", ...builtIn },
    { Tool: "made-up-server-tool", Source: "cli", ...mcp },
  ]);
  assert.deepEqual(shown["MCP servers (this month)"], [{ "MCP server": "made-up-server", ...mcp }]);
  assert.deepEqual(shown["Waiting for permission (this month)"], [{ waiting_minutes: 0.5 }]);
});

test("sub-agents are shown with the tool calls and credits of their runs", async (t) => {
  const agent = "made-up-agent-0";
  const shown = await toolPanels(
    t,
    [
      { agent, nanoAiu: 2e9 },
      { agent, nanoAiu: null },
      { agent: "made-up-agent-1", nanoAiu: 3e9 },
      // Of the session's own agent, and of the same agent ID in another session.
      { agent: null, nanoAiu: 100e9 },
      { agent, session: "made-up-other", nanoAiu: 100e9 },
    ],
    [{ agent }, { agent }, { agent: null }],
    [{}, { outcome: "failed" }, { ...lastMonth, agent: "made-up-old" }],
  );
  assert.deepEqual(shown["Sub-agents (this month)"], [
    {
      "Sub-agent": "made-up-name", Source: "cli", Runs: 2, Failed: 1, "Duration, min": 2, "Tool calls": 2,
      "AI credits": 5, "Calls without credits": 1,
    },
  ]);
});

test("the same tool or sub-agent name is shown per source", async (t) => {
  const shown = await toolPanels(t, [], [{}, {}, { source: "app" }], [{}, { source: "app" }]);
  const rows = (title: string) => (shown[title] as Record<string, unknown>[]).map((row) => [row.Source, row.Calls ?? row.Runs]);
  assert.deepEqual(rows("Tool calls (this month)"), [["cli", 2], ["app", 1]]);
  assert.deepEqual(rows("Sub-agents (this month)"), [["app", 1], ["cli", 1]]);
});

test("the tool panels work with no records", async (t) => {
  assert.deepEqual(await toolPanels(t), {
    "Waiting for permission (this month)": [{ waiting_minutes: 0 }],
    "Tool calls (this month)": [],
    "MCP servers (this month)": [],
    "Sub-agents (this month)": [],
  });
});

test("the Copilot dashboards and alerts are grouped, and lead to each other", () => {
  const read = (path: string) => readFileSync(new URL(`../grafana/provisioning/${path}`, import.meta.url), "utf8");
  assert.match(read("dashboards/usage.yaml"), /^ +folder: Copilot$/m);
  assert.match(read("alerting/budget.yaml"), /^ +folder: Copilot$/m);
  for (const name of ["copilot-credits", "copilot-tools"]) {
    const { tags, links } = JSON.parse(read(`dashboards/${name}.json`));
    assert.deepEqual(tags, ["copilot"], name);
    assert.deepEqual(links.map((link: { type: string; tags: string[] }) => [link.type, link.tags]), [["dashboards", ["copilot"]]], name);
  }
});
