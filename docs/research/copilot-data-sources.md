# GitHub Copilot data sources

Checked 2026-12-31 with Copilot CLI 1.0.129 on Linux under WSL2, VS Code on
Windows with a WSL remote, and two apps built on the Copilot SDK. The
investigation is the OpenSpec change `spike-copilot-data-sources`, closed on
2027-01-01. What it left untested is said where it matters.

Evidence labels: **seen** means observed on the machine above, **docs** means
stated by official documentation but not tried.

## What each surface gives

| Data | CLI | SDK apps | VS Code Chat, older harness | VS Code Chat, agent host |
|---|---|---|---|---|
| Tokens per model call | database, logs, telemetry | logs, telemetry | chat files, telemetry | database, logs, telemetry |
| AI credits per model call | database, logs, telemetry | logs, telemetry | chat files only | database, logs, telemetry |
| Model, latency | database, telemetry | logs, telemetry | chat files, telemetry | database, logs, telemetry |
| Tool calls | logs, telemetry | logs, telemetry | telemetry metrics | logs, telemetry |
| Agents and sub-agents | logs, telemetry | logs, telemetry | partly | no sub-agents seen |
| Skills, hooks, permissions | logs, telemetry | logs, telemetry | not checked | logs |
| History before collection was set up | yes | yes | yes | yes |

All cells are **seen**. The agent host is the current chat harness and runs the
same runtime as the CLI.

## Local files

### CLI home (`~/.copilot`)

- `session-store.db` (SQLite) has `assistant_usage_events`: one row per model call
  with session, agent, model, token types, `total_nano_aiu` (1 AI credit = 1e9),
  duration, time to first token, finish reason and initiator. Also `sessions`,
  `turns`, `session_files` and `session_refs`. **seen**
- `session-state/<session>/events.jsonl` has typed events, among them
  `session.usage_record`, `tool.execution_start` and `_complete`,
  `subagent.started` and `_completed`, `skill.invoked`, `hook.start`,
  `permission.requested`, `session.error`, `session.compaction_complete` and
  `abort`. **seen**
- Sessions from the CLI, from SDK clients and from the VS Code agent host all
  land here, and most logs name their client. **seen**
- **The database does not cover all of them.** 220 of 221 CLI sessions and all 11
  agent host sessions had rows in it, but none of the 69 SDK client sessions,
  although their logs hold usage records. A total taken from the database alone
  misses them: under 1% of one month's credits here. **seen**
- Some logs name no client, and most of those sessions have no usage records.
  What wrote them is unknown. **seen**

`turns` and most events hold prompts, responses, tool arguments or file contents.

### Database and logs compared

CLI home, matched on session, tokens and credits: **seen**

- The logs have `session.usage_record` events from October 2026. The database has
  usage rows from July, so it is the one of the two to use for older history.
- Context compaction calls have no usage record in the logs. Their tokens and
  credits are in `session.compaction_complete`. All 38 database compaction rows
  since November matched such an event, and they were the only database rows
  since November with no usage record.
- Those calls held about 2% of the month's credits in the database, so a log
  reader that skips compaction undercounts.

The first implementation reads the logs only
([ADR-0006](../adr/adr-0006-read-usage-from-session-logs-first.md)).

### SDK apps

An app that sets its own base directory keeps session logs there, with no
session database. **seen**

The app may be signed in to a different account from the CLI, with a separate
budget. **seen** in the earlier prototype.

### VS Code Chat

`workspaceStorage/<id>/chatSessions/` on the machine that runs the VS Code window
(the Windows side for a WSL remote) holds per-request `promptTokens`,
`completionTokens`, `copilotCredits`, `modelId` and `elapsedMs`. **seen**

Only the older harness writes these. A test message sent through the agent host
wrote nothing there. **seen** The documentation says the older local harness is
deprecated, with removal planned for February 2027. **docs**

### VS Code agent host

A chat message through the agent host writes the same session log and database
rows as the CLI, in the CLI home on the machine running the agent host (the WSL
side for a WSL remote). **seen**

It also keeps its own SQLite databases under the VS Code server's data folder:
`agent-host.db`, an index of sessions, and `agentSessionData/<id>/session.db`,
whose `turn_usage` table holds tokens, credits and quota snapshots. The same
files hold responses and file contents. **seen**

## OpenTelemetry

| | CLI and SDK apps | VS Code Chat |
|---|---|---|
| Signals | traces, metrics | traces, metrics, events |
| Default service name | `github-copilot` | `copilot-chat` |
| File output instead of OTLP | `COPILOT_OTEL_FILE_EXPORTER_PATH` (**docs**) | `exporterType: "file"`, or a local SQLite span store (**docs**) |
| Content capture | off by default (**docs**) | off by default (**docs**) |

- By default SDK apps and the VS Code agent host report under the same service
  name as the CLI, so service alone does not tell them apart. **seen**
- `OTEL_SERVICE_NAME` changes it. **seen** in the CLI on 2027-01-01, against a
  local stand-in model, so with no AI credits used. The SDK (1.0.9) gives the
  runtime it starts the app's environment unless the app sets `env`, so an app
  can name itself this way. Not tried through an app.
- The SDK's `sourceName`, or `COPILOT_OTEL_SOURCE_NAME`, names the
  instrumentation scope, not the service. **docs**
- In the agent host test, the only `copilot-chat` spans were next edit
  suggestions (agent name `XtabProvider`), with tokens and no credits. The chat
  itself arrived as `github-copilot`. **seen**
- Chat spans from the CLI, SDK apps and the agent host carry
  `github.copilot.nano_aiu`. `copilot-chat` spans carry tokens but no credits.
  **seen**
- Spans carry `enduser.pseudo.id`, and agent spans carry repository, branch and
  commit, with content capture off. **seen**
- The CLI (1.0.129) exports traces and metrics to a plain `http://` endpoint on
  the same machine, so a receiver there needs no TLS certificates. The earlier
  prototype used TLS because the CLI then refused `http://`. **seen** on
  2027-01-01.
- The file exporter was not compared with the database and logs.

## Joining the sources

Tested on 228 chat spans from a 24-hour window: **seen**

| Join | Result |
|---|---|
| Span `github.copilot.service_request_id` to log `usage.serviceRequestId` | 226 of 228 spans; credits and tokens identical in all 226 |
| Database row to log record, by session, tokens and credits (7 days) | 417 of 419 rows |
| Database `event_id` to any log or span ID tried | no match |

In the agent host test, both spans matched their log records on the same ID.
**seen**

So a model call can be stored once even when several sources report it. The
database has no request ID, so joining it relies on session and values.

## GitHub APIs

| API | Gives | Who can use it |
|---|---|---|
| `GET /users/{username}/settings/billing/ai_credit/usage` (also `premium_request`, `usage/summary`) | Billed usage by model and token type, past 24 months | Only for a plan you bought yourself; usage billed through an organisation or enterprise is **not** included (**docs**). `gh` needs the `user` scope (**seen**) |
| Same under `/organizations/{org}/…` | The same, for the organisation | Organisation administrators (**docs**) |
| Copilot usage metrics reports, `/orgs/{org}/copilot/metrics/reports/…` and enterprise equivalents | Daily files, including per-user rows | Owners or holders of a metrics permission (**docs**) |
| `GET /copilot_internal/user` | Plan, quota entitlement, credits used and remaining, reset date | The signed-in user. **Undocumented** and may change without notice (**seen** with an individual plan on github.com and an enterprise plan on a data residency host) |

Which of these work depends on the account that pays for the usage:

- **Individual plan:** the user billing endpoints and the quota endpoint.
- **Organisation or enterprise plan, ordinary member:** none of the documented
  ones. The undocumented quota endpoint does work, and gives the credits used.

A developer can use more than one account, for example the CLI and `gh` signed in
to different ones. Each account needs its own credentials and its own budget.

## Quota

The Copilot SDK call `account.getQuota` (marked experimental) returns, per quota:
entitlement, used, remaining percentage, overage and reset date. It uses the
existing Copilot login, so it needs no GitHub token, and it makes no model call.
**seen** Session logs (`model.model_call_success`) and the agent host's
`turn_usage` also store quota snapshots. **seen**

On an enterprise account every quota came back unlimited with nothing used, so
this call gives neither a budget nor a usage figure there. **seen**

`GET /copilot_internal/user` does give the usage figure for that account:
`credits_used` for the month, equal to the figure VS Code shows. **seen** Calling
it needs a token for the account's host, here from a `gh` login. The SDK call
does not return this field.

### Local totals against GitHub's figure

One month, compared with GitHub's figure for the same account:
**seen**

| Summed from | Result |
|---|---|
| CLI database only | 9% below |
| CLI database, logs of sessions missing from it, and SDK app logs for the time the app was on this account | under 1% below |
| The same, plus the app's usage from before it moved to this account | 11% above |

So local records can carry a budget alert, provided every source is read and
usage is attributed to the right account. The remaining gap is unexplained.

The collector, which reads session logs only, was compared on 2026-12-31: its
total for December, from the CLI home and one SDK app for the time it was on this
account, was 0.7% below GitHub's figure read at the same time. **seen** GitHub's
reset date was 00:00 UTC on 1 January, so its month is the UTC calendar month.

## How long data is kept

Nothing found expires session data by age with default settings. It goes when
someone, or a program, deletes it. Process logs are the exception.

| Data | What removes it | Evidence |
|---|---|---|
| CLI home: session folders | Deleting the session, including with `/session prune` or `/session delete`. Nothing expires them (`copilot help sessions`) | **docs** |
| CLI database: the session's rows, usage rows included | Deleting the session | **seen** |
| CLI process logs | Age over 7 days, or not among the newest 50 | **docs** |
| SDK app session logs | The app calling `deleteSession`. An optional idle timeout, off by default, cleans up sessions; the documentation does not say that it removes files | **docs** |
| VS Code chat session files (older harness) | Deleting chats. The list VS Code keeps is capped at 400 sessions, but the code that trims it does not delete files | source code |
| VS Code agent host sessions | Deleting the session. A preview setting, off by default, deletes some completed sessions after a grace period | **docs** |

Deletion was tested in a throwaway CLI home with a local stub model: one prompt,
then `deleteSession` from the SDK. The session folder and its rows in `sessions`,
`turns`, `assistant_usage_events` and `search_index` were all gone. So **credits
already spent disappear from local totals when a session is deleted**, while
GitHub's own figure keeps them.

On this machine the oldest files are months old: CLI session folders from
February 2026, database sessions from May, database usage rows from July, and VS
Code chat files from July 2025. **seen** Why the usage rows start later than the
sessions was not checked.

Not tested: `/session prune` itself, what rewinding a session does to its usage
records, and whether deleting a chat in VS Code removes the agent host's files.

## Also available

Copilot hooks run a command on events such as `sessionStart`, `preToolUse`,
`postToolUse`, `errorOccurred` and `agentStop`, in the CLI and in VS Code.
**docs** They could push events without reading files, but add nothing seen so far
that the logs lack.

## What this means for the design

1. No single source is complete: credits and history come from files, live latency
   and errors from telemetry, billed totals from APIs.
2. Local files are the only source that covers every surface with credits.
3. Every source needs to say which account it belongs to.
4. Local formats are undocumented, so adapters need format checks.
5. The CLI adapter also covers current VS Code Chat.
6. A budget for alerts has to be set by the user, because the account may report
   none. Usage against it is summed from the local records, and checked against
   GitHub's figure where that can be read.
7. The event store has to keep its own copy of each record, and collect it before
   the session is deleted.

## References

- https://docs.github.com/en/rest/billing/usage
- https://docs.github.com/en/rest/copilot/copilot-usage-metrics
- https://docs.github.com/en/copilot/reference/hooks-configuration
- https://code.visualstudio.com/docs/agents/guides/monitoring-agents
- https://code.visualstudio.com/docs/agents/run/sessions/manage-sessions
- https://docs.github.com/en/copilot/how-tos/copilot-sdk/features/session-persistence
- https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/chat/common/model/chatSessionStore.ts
- https://github.com/github/copilot-sdk/blob/main/docs/observability/opentelemetry.md
- `copilot help monitoring`, `copilot help sessions`
