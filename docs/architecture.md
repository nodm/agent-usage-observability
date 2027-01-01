# Architecture

Status: draft. Built: the collection of model calls, tool calls and sub-agent runs
from session logs, monthly totals, credits and tools dashboards, budget alerts and
GitHub's monthly total. Not built: other sources and other alerts.

## Goals

1. Collect all usage data that AI coding agents and agent SDKs make available.
2. Show it as dashboards and metrics.
3. Alert on it, for example before an AI credit budget runs out.

## Scope of iteration 1

GitHub Copilot, for one developer on one machine
([ADR-0002](adr/adr-0002-start-with-github-copilot-for-one-local-developer.md)).

One Copilot account is tracked for now. Usage billed to other accounts is left out
of totals and budgets. Which account a record belongs to is decided by the
directories the user lists, each optionally from a start time
([ADR-0010](adr/adr-0010-assign-records-to-an-account-by-source-directory.md)).

The monthly credit budget is a setting of the user's, not something read from the
account, which may report no limit
([ADR-0011](adr/adr-0011-keep-the-budget-local-and-alerts-in-grafana.md)).

## Data sources

Details and evidence are in
[research/copilot-data-sources.md](research/copilot-data-sources.md).

| Source | How it arrives | Good for |
|---|---|---|
| OpenTelemetry from CLI, VS Code and SDK apps (later) | Pushed while the tool runs | Latency, tool calls, errors, live view |
| CLI session logs | Read from disk, also after the fact | Credits, tokens |
| CLI session database (later) | Read from disk | Older history, checking totals |
| VS Code chat session files (later) | Read from disk | History from the older VS Code chat harness |
| Copilot SDK quota call | Asked on demand | Entitlement and reset date |
| Copilot quota endpoint (undocumented) | Asked every minute through the user's `gh` login | GitHub's own total of credits used this month |
| GitHub APIs | Polled | Billed usage, where the account's role allows |

Current VS Code Chat (the agent host) writes the same files and telemetry as the
CLI, so one adapter covers both.

Iteration 1 takes usage from the session logs, not the database
([ADR-0006](adr/adr-0006-read-usage-from-session-logs-first.md)).

## Shape

A SQL event store that this project owns is the source of truth, with Grafana as
the first user interface
([ADR-0003](adr/adr-0003-event-store-as-source-of-truth.md)).

The application is written in TypeScript
([ADR-0007](adr/adr-0007-write-the-application-in-typescript.md)). The store is
SQLite, reached only through one storage module, and dashboards read database
views, so that PostgreSQL can replace it
([ADR-0008](adr/adr-0008-store-records-in-sqlite.md)).

The collector and Grafana run as two rootless Podman containers. The collector
reads the session logs every minute, with no network access
([ADR-0009](adr/adr-0009-run-the-collector-and-grafana-in-podman.md)).

GitHub's figure is fetched by a systemd user service on the host, so that the
token stays with `gh`
([ADR-0012](adr/adr-0012-fetch-githubs-figure-from-the-host.md)).

Built so far:

- The log adapter reads each configured Copilot directory and copies only the
  fields of a record. A log it does not understand is reported.
- The storage module keeps one record per model call, keyed by GitHub's request
  ID, or by the event ID when there is none. Records stay after their session is
  deleted. It upgrades an older database when it opens it.
- The log adapter also joins the events of each tool call and sub-agent run into
  one record, without arguments, results or error messages. The storage module
  keeps one record per tool call ID, and completes it when a later end is read.
- The collector saves the budget from the configuration when it starts.
- Views carry the logic: `usage_call` gives each call its UTC month, day and AI
  credits, `current_month_call` keeps this month's, and `budget_status` compares
  them with the budget. `current_month_tool_call` and
  `current_month_subagent_run` give this month's tool calls and runs. The
  `totals` command, the dashboards and the alert rules read the views.
- The `quota` command saves GitHub's figure. `budget_status` counts it against
  the budget when it was fetched in the last 10 minutes, and the collected calls
  otherwise.
- Grafana runs on `127.0.0.1`, port 3300 by default, with that database as a data
  source. Two dashboards of the current month, for credits and for tools and
  sub-agents, and two alert rules, at 70% and 90% of the budget, are provisioned
  from files. Alerts are shown in Grafana only. It
  downloads its SQLite plugin once and otherwise sends nothing.

```mermaid
flowchart LR
  subgraph sources[GitHub Copilot]
    otel[OpenTelemetry]
    files[Local session logs]
    api[GitHub APIs]
  end
  subgraph app[This project]
    adapters[Source adapters] --> normalise[Normalise and deduplicate] --> store[(Event store)]
  end
  otel -. planned .-> adapters
  files --> adapters
  api --> adapters
  store --> dash[Dashboards]
  store --> alerts[Alerts]
```

- One adapter per source. A new agent adds adapters, not a new pipeline.
- One record per model call and per tool call, whatever reported it. The same call
  from two sources is stored once.
- Metrics are queries over stored records, so they can be recomputed.

## Constraints

- Local only: no usage data is sent off the machine, only requests to GitHub for
  its own figures. Services listen on `127.0.0.1`.
- No prompts, responses, tool arguments or results, or file contents are stored
  ([ADR-0004](adr/adr-0004-do-not-store-conversation-content.md)).
- Local files are undocumented formats that change between releases. An adapter
  must fail visibly on a format it does not know, not count zero.
- Telemetry carries a pseudonymous user ID and repository names even with content
  capture off.

## Open questions

| Question | Notes |
|---|---|
| Keep the OpenTelemetry Collector? | Needed only if the app does not receive OTLP itself |
| How long is data kept? | Copilot keeps its own until a session is deleted, which also removes its usage records |
| Which alerts next? | The credit budget is built. Candidates: collection stopped, unusual spend |
