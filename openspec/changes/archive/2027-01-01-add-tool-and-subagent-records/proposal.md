# Proposal

## Why

The store knows what each model call cost, but not what the agent did with it:
which tools ran, which failed, how long they took and which sub-agents did the
work. The session logs the collector already reads hold this.

## What Changes

- The log adapter also records each tool call: tool, MCP server, agent, start
  time, outcome, duration and time spent waiting for permission.
- It also records each sub-agent run: name, model, agent, start time, outcome and
  duration.
- No arguments, results, descriptions or error messages are stored
  ([ADR-0004](../../../../docs/adr/adr-0004-do-not-store-conversation-content.md)).
- A database from an earlier version reads every log once more, so that sessions
  collected before also get these records.
- A second Grafana dashboard shows the current month's tool calls, MCP servers,
  sub-agents and time spent waiting for permission.
- Both dashboards and the budget alerts move to a **Copilot** folder, and each
  dashboard has a menu that leads to the others.

Out of scope:

- Hooks, skills, permission decisions, session summaries, compaction reports.
- Telemetry (OpenTelemetry).
- Alerts on tools, and changes to the `totals` command or to what the credits
  dashboard shows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `copilot-usage-collection`: tool calls and sub-agent runs are recorded.
- `usage-reporting`: a dashboard shows them.

## Impact

- `src/adapters/copilot-logs/`, `src/store/`, `src/collect.ts`.
- A schema upgrade, and one slow first collection after it.
- A new dashboard file under `grafana/provisioning/dashboards/`.
- README and `docs/architecture.md`.
- No new dependency and no new decision record: the design already has one record
  per tool call, and ADR-0004 already allows tool names.
