# Tasks

## 1. The unproven assumptions

Read structure only from real logs: counts and field names, no values.

- [x] 1.1 Check that one `agentId` belongs to only one sub-agent run in a session; record the result in design.md and stop for a decision if it does not, since credits would count twice
- [x] 1.2 For runs that end twice, check whether the later `durationMs` includes the earlier one; record in design.md whether the adapter takes the last or adds them
- [x] 1.3 Check that `permission.requested` and `permission.completed` pair by `requestId` and fall between the start and end of their tool call; record the share that does not

## 2. Records

Work in a separate git worktree (see design.md, Risks).

- [x] 2.1 Add the upgrade step with `tool_call`, `subagent_run` and an empty `log_file`, and save both records; verify with tests that an older database keeps its model calls, reads its logs again, and that a later end replaces a record and an earlier one does not
- [x] 2.2 Read tool calls and permission waiting in the log adapter; verify with tests for each scenario of "Every tool call is recorded" and "Permission waiting is recorded apart"
- [x] 2.3 Read sub-agent runs; verify with tests for "Every sub-agent run is recorded", including a run whose `agentId` differs from its `toolCallId`
- [x] 2.4 Report events with missing fields; verify with made-up content in every content field that none reaches output or the database

## 3. Dashboard and documents

- [x] 3.1 Add the views and `copilot-tools.json`; verify with tests in `test/grafana.test.ts` for each scenario of the two reporting requirements
- [x] 3.2 Update the README and `docs/architecture.md`; verify `pnpm test`, `pnpm typecheck` and `pnpm exec openspec validate --all` pass

## 4. Check against real usage

- [x] 4.1 Ask the user, then back up the database and run the new collector on it; verify the month's model calls and credits are unchanged, a second pass adds nothing, and note how long the first pass took Done: unchanged; the first pass took about 10 s.
- [x] 4.2 Open the dashboard in Grafana and check that the tool and sub-agent panels show data without errors Done: panels with data were checked on a copy in a separate Grafana, and the user opened the dashboards on the real stack, which had no usage in the current month yet.
