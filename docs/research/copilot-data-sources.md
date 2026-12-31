# GitHub Copilot data sources

Checked 2026-12-31 with Copilot CLI 1.0.129 on Linux under WSL2, VS Code on
Windows with a WSL remote, and two apps built on the Copilot SDK. The
investigation is the OpenSpec change `spike-copilot-data-sources`; what is still
untested is listed in its `tasks.md`.

Evidence labels: **seen** means observed on the machine above, **docs** means
stated by official documentation but not tried.

## What each surface gives

| Data | CLI | SDK apps | VS Code Chat | VS Code agent host |
|---|---|---|---|---|
| Tokens per model call | database, logs, telemetry | logs, telemetry | chat files, telemetry | database, logs |
| AI credits per model call | database, logs, telemetry | logs, telemetry | chat files only | database, logs |
| Model, latency | database, telemetry | logs, telemetry | chat files, telemetry | database, logs |
| Tool calls | logs, telemetry | logs, telemetry | telemetry metrics | logs |
| Agents and sub-agents | logs, telemetry | logs, telemetry | partly | no sub-agents seen |
| Skills, hooks, permissions | logs, telemetry | logs, telemetry | not checked | logs |
| History before collection was set up | yes | yes | yes | yes |

All cells are **seen**, except that telemetry from VS Code agent host sessions was
not checked.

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

### SDK apps

An app that sets its own base directory keeps session logs there, with no
session database. **seen**

The app may be signed in to a different account from the CLI, with a separate
budget. **seen** in the earlier prototype.

### VS Code Chat

`workspaceStorage/<id>/chatSessions/` on the machine that runs the VS Code window
(the Windows side for a WSL remote) holds per-request `promptTokens`,
`completionTokens`, `copilotCredits`, `modelId` and `elapsedMs`. **seen**

No file there was newer than mid-November 2026. The likely reason is the move to
the agent host, but this is not confirmed. The documentation says the older local
harness is deprecated, with removal planned for February 2027. **docs**

## OpenTelemetry

| | CLI and SDK apps | VS Code Chat |
|---|---|---|
| Signals | traces, metrics | traces, metrics, events |
| Default service name | `github-copilot` | `copilot-chat` |
| File output instead of OTLP | `COPILOT_OTEL_FILE_EXPORTER_PATH` (**docs**) | `exporterType: "file"`, or a local SQLite span store (**docs**) |
| Content capture | off by default (**docs**) | off by default (**docs**) |

- SDK apps report under the same service name as the CLI, so they cannot be told
  apart by service alone. Setting a service name per app would fix that. **seen**
- CLI and SDK chat spans carry `github.copilot.nano_aiu`. VS Code Chat spans carry
  tokens but no credits. **seen**
- Spans carry `enduser.pseudo.id`, and agent spans carry repository, branch and
  commit, with content capture off. **seen**
- The CLI's help now shows plain `http://localhost` endpoints. The earlier
  prototype needed TLS because the CLI refused `http://`; that may no longer be
  true. **docs**, not tried.

## Joining the sources

Tested on 228 chat spans from a 24-hour window: **seen**

| Join | Result |
|---|---|
| Span `github.copilot.service_request_id` to log `usage.serviceRequestId` | 226 of 228 spans; credits and tokens identical in all 226 |
| Database row to log record, by session, tokens and credits (7 days) | 417 of 419 rows |
| Database `event_id` to any log or span ID tried | no match |

So a model call can be stored once even when several sources report it. The
database has no request ID, so joining it relies on session and values.

## GitHub APIs

| API | Gives | Who can use it |
|---|---|---|
| `GET /users/{username}/settings/billing/ai_credit/usage` (also `premium_request`, `usage/summary`) | Billed usage by model and token type, past 24 months | Only for a plan you bought yourself; usage billed through an organisation or enterprise is **not** included (**docs**). `gh` needs the `user` scope (**seen**) |
| Same under `/organizations/{org}/…` | The same, for the organisation | Organisation administrators (**docs**) |
| Copilot usage metrics reports, `/orgs/{org}/copilot/metrics/reports/…` and enterprise equivalents | Daily files, including per-user rows | Owners or holders of a metrics permission (**docs**) |
| `GET /copilot_internal/user` | Plan, quota entitlement, credits used and remaining, reset date | The signed-in user. **Undocumented** and may change without notice (**seen** on github.com with an individual plan) |

Which of these work depends on the account that pays for the usage:

- **Individual plan:** the user billing endpoints and the quota endpoint.
- **Organisation or enterprise plan, ordinary member:** none of the documented
  ones. Only the quota endpoint might work; untested.

A developer can use more than one account, for example the CLI and `gh` signed in
to different ones. Each account needs its own credentials and its own budget.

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

## References

- https://docs.github.com/en/rest/billing/usage
- https://docs.github.com/en/rest/copilot/copilot-usage-metrics
- https://docs.github.com/en/copilot/reference/hooks-configuration
- https://code.visualstudio.com/docs/agents/guides/monitoring-agents
- https://github.com/github/copilot-sdk/blob/main/docs/observability/opentelemetry.md
- `copilot help monitoring`
