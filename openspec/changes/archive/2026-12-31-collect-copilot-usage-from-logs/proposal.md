## Why

Nothing is built yet, and Copilot's records of spent credits disappear when a
session is deleted. Collecting them into our own store is the first step towards
dashboards and a budget alert.

## What Changes

- Add a command that reads Copilot session logs and stores one record per model
  call, context compaction included.
- Running it again adds only new calls.
- The user lists which Copilot directories belong to the tracked account, each
  optionally from a start time. Without a list, the CLI home is read.
- Add a command that shows calls, tokens and AI credits per month.
- Run the collector and Grafana in Podman containers from a `compose.yaml`. The
  collector collects every 5 minutes, so that little is lost when a session is
  deleted.
- Removing the containers loses no data.
- Logs in an unknown format are reported, not counted as zero.
- No conversation content is stored or printed.

## Capabilities

### New Capabilities

- `copilot-usage-collection`: reading Copilot session logs into stored model call
  records.
- `usage-reporting`: monthly usage totals from the stored records.

### Modified Capabilities

None.

## Impact

- The first application code, in TypeScript
  ([ADR-0007](../../../../docs/adr/adr-0007-write-the-application-in-typescript.md)),
  with a SQLite store
  ([ADR-0008](../../../../docs/adr/adr-0008-store-records-in-sqlite.md)).
- Development dependencies only: the TypeScript compiler and Node.js types.
- Reads Copilot's session logs, without changing them
  ([ADR-0006](../../../../docs/adr/adr-0006-read-usage-from-session-logs-first.md)).
- Writes a database in the user's data directory, outside the repository.
- Needs Podman and `podman-compose`. Restarting after a reboot uses Podman's own
  systemd service
  ([ADR-0009](../../../../docs/adr/adr-0009-run-the-collector-and-grafana-in-podman.md)).

## Out of scope

- Tool calls, agents, skills and errors.
- Dashboards and alerts. Grafana runs with its data source and no dashboards.
- Testing with Docker.
- OpenTelemetry, `session-store.db`, VS Code chat files and GitHub APIs.
- Importing usage that the logs do not hold.
- PostgreSQL.
