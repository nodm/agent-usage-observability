# Architecture

Status: draft. Nothing is built yet.

## Goals

1. Collect all usage data that AI coding agents and agent SDKs make available.
2. Show it as dashboards and metrics.
3. Alert on it, for example before an AI credit budget runs out.

## Scope of iteration 1

GitHub Copilot, for one developer on one machine
([ADR-0002](adr/adr-0002-start-with-github-copilot-for-one-local-developer.md)).

One Copilot account is tracked for now. Usage billed to other accounts is left out
of totals and budgets.

## Data sources

Details and evidence are in
[research/copilot-data-sources.md](research/copilot-data-sources.md).

| Source | How it arrives | Good for |
|---|---|---|
| OpenTelemetry from CLI, VS Code and SDK apps | Pushed while the tool runs | Latency, tool calls, errors, live view |
| CLI session database and session logs | Read from disk, also after the fact | Credits, tokens, history |
| VS Code chat session files | Read from disk | Credits and tokens for VS Code Chat |
| GitHub APIs | Polled | Quota and billed usage, including other machines |

## Shape

A SQL event store that this project owns is the source of truth, with Grafana as
the first user interface
([ADR-0003](adr/adr-0003-event-store-as-source-of-truth.md)).

```mermaid
flowchart LR
  subgraph sources[GitHub Copilot]
    otel[OpenTelemetry]
    files[Local databases and logs]
    api[GitHub APIs]
  end
  subgraph app[This project]
    adapters[Source adapters] --> normalise[Normalise and deduplicate] --> store[(Event store)]
  end
  otel --> adapters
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

- Local only: nothing is sent off the machine, and services listen on `127.0.0.1`.
- No prompts, responses, tool arguments or results, or file contents are stored
  ([ADR-0004](adr/adr-0004-do-not-store-conversation-content.md)).
- Local files are undocumented formats that change between releases. An adapter
  must fail visibly on a format it does not know, not count zero.
- Telemetry carries a pseudonymous user ID and repository names even with content
  capture off.

## Open questions

| Question | Notes |
|---|---|
| Which database engine? | Has to work as a Grafana data source |
| Which implementation language? | TypeScript and Python are the candidates |
| Keep the OpenTelemetry Collector? | Needed only if the app does not receive OTLP itself |
| How is a record's account known? | An SDK app can be billed to a different account from the CLI |
| How long is data kept? | Also unknown: how long Copilot keeps its own files |
| Which alerts first? | Candidates: credit budget, unusual spend, collection stopped |
