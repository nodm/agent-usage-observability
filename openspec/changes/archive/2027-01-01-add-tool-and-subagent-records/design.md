# Design

## Context

See [proposal.md](proposal.md) for motivation. The log adapter reads whole logs
and skips unchanged ones. The store adds a model call once and never changes it.
Tool calls and runs differ: they can be unfinished when first read.

Events used, checked on the development machine across several hundred logs. Each
has `timestamp`, and `agentId` on the envelope when a sub-agent is the actor.

| Event | Fields read from `data` |
|---|---|
| `tool.execution_start` | `toolCallId`, `toolName`, `mcpServerName` |
| `tool.execution_complete` | `toolCallId`, `success`, `error.code` |
| `permission.requested` | `requestId`, `permissionRequest.toolCallId` |
| `permission.completed` | `requestId`, `toolCallId` |
| `subagent.started` | `toolCallId`, `agentName`, `model` |
| `subagent.completed`, `.failed` | `toolCallId`, `durationMs`, `model`, `cancelled` |

Seen there:

- Tool call IDs did not repeat. A few calls have no end, and a few ends have no
  start.
- `error.code` was `failure`, `denied` or `rejected`.
- A sub-agent's model calls carry the `agentId` of its sub-agent events, which is
  not always the `toolCallId`.
- Some runs end twice.

## Goals / Non-Goals

**Goals:**

- Store facts about each call and run, and derive every figure in views.

**Non-Goals:**

- Keeping each turn of a sub-agent that ends twice.
- Token and tool totals from sub-agent events.

## Decisions

### Two tables

| Table | Key | Columns besides source and session |
|---|---|---|
| `tool_call` | `toolCallId` | agent, start, end, tool, MCP server, outcome, duration, waiting |
| `subagent_run` | `toolCallId` | agent, start, end, name, model, outcome, duration |

The adapter joins the events of one log into one record. The store inserts it, and
replaces a stored record only with one that ended later, or ended at all. So a
copied or shorter log cannot undo a result.

Alternative: one table of raw events. Rejected: every query would have to pair
starts with ends.

### Outcome is a fixed word

Only `ok`, `failed`, `denied`, `rejected` and `cancelled` are stored. Any other
error code becomes `failed`, and messages are never read.

### Names

Tool, MCP server and sub-agent names are stored. They are the metadata that
ADR-0004 allows, including names the user made up, and stay in the local database.

### Totals come from the stored calls

A run's credits and tool calls are counted from `model_call` and `tool_call` with
the same session and agent. Alternative: store `totalTokens` and `totalToolCalls`
from the end event. Rejected: they hold no credits, and they did not match the
stored calls for about one run in ten. Why is unknown.

### Duration and waiting

A tool call's duration is end minus start. Waiting is the part of the time from
`permission.requested` to `permission.completed` that falls inside the call,
summed per call. Running time is the difference, never below zero. A tool that
asks the user a question still includes the answer time.

The call is the one named by `permission.completed`, or else by
`permissionRequest.toolCallId`.

### A run that ends twice

A run whose end has no `durationMs` gets end minus start.

The last end wins. Its duration and token count were never lower than the first's
in any of the runs that ended twice, which points to running totals. This is an
inference: no documentation says so.

## Checked before building

- Each `agentId` of a sub-agent event belonged to one run.
- About half of the permission requests name no tool call. Together they waited a
  few seconds, so they are left out.
- Of the requests that name a call, about 96% were asked and answered inside it.
  Almost all others were asked just before the call started. Less than 1% of the
  waiting fell outside a call.

### Reading again

The upgrade step creates the tables and views, and a new table for the read
state, which starts empty. Model calls are deduplicated by their ID, so reading
again adds none.

Alternative: empty `log_file`. Rejected: an earlier version that is still running,
such as the collector before it is rebuilt, would read the logs again first and
mark them as read. `log_file` stays for a roll back.

### A second dashboard

`copilot-tools.json`, beside the credits dashboard. Alternative: more rows on the
existing one, which is about the budget and already full.

## Risks / Trade-offs

- [The host service for GitHub's figure runs from the repository checkout and
  upgrades the database it opens] → implement in a separate git worktree, and back
  up the database before the upgrade runs on real data.
- [The first collection reads every log] → once only; note how long it takes.
- [Logs are an undocumented format] → report missing fields, as for model calls.
- [A deleted session's records cannot be filled in] → accepted.

## Migration Plan

Remove the containers and stop the host service, back up the database, update the
checkout, then rebuild and start, as the README's upgrade steps say. A running
Grafana would file the changed dashboards in the old folder, and `up --build` can
leave the old collector running. To
roll back, run the earlier version: it leaves a newer database as it is and
ignores the new tables.
