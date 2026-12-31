# Design

## Context

See [proposal.md](proposal.md) for motivation and the specs for behaviour. There
is no application code yet. The sources are described in the
[research](../../../../docs/research/copilot-data-sources.md).

Checked on the development machine across the CLI home and two SDK app folders:

- Every log starts with a `session.start` event of format `version` 1.
- Every `session.usage_record` has a unique `usage.serviceRequestId`.
- `session.compaction_complete` carries its usage in `compactionTokensUsed`. Some
  have no service request ID, and some have no usage at all.
- About 850 MB of logs, so reading everything on every run is wasteful.

Field names in `events.jsonl`, so that real logs need not be opened again. Each
line has `type`, `id`, `timestamp`, `data` and, for a sub-agent, `agentId`. The
session is the folder name.

| Record | `session.usage_record` | `session.compaction_complete` |
|---|---|---|
| Request ID | `data.usage.serviceRequestId` | `data.serviceRequestId` |
| Usage object | `data.usage` | `data.compactionTokensUsed` |

Both usage objects hold `model`, `inputTokens`, `outputTokens`,
`cacheReadTokens`, `cacheWriteTokens`, `duration` and
`copilotUsage.totalNanoAiu`. Ordinary calls also have `reasoningTokens` and
`initiator`.

`inputTokens` includes cache reads and writes, so they are never added to it.
Checked against the logs: it equals the billed input, cache read and cache write
counts in `copilotUsage.tokenDetails`, for every call that has them.
`reasoningTokens` is missing from some ordinary calls too, and a compaction can
have usage without `copilotUsage`.

## Goals / Non-Goals

**Goals:**

- A store and one source adapter that later adapters can follow.
- Storage that PostgreSQL can replace
  ([ADR-0008](../../../../docs/adr/adr-0008-store-records-in-sqlite.md)).

**Non-Goals:**

- A plugin system for adapters.
- A migration tool. The schema has a version number, and the first one is 1.

## Decisions

### Layout

| Module | Does |
|---|---|
| `src/store/` | The only code that knows SQL. Async interface: save the calls of one log together with its read state, get the read state, get monthly totals |
| `src/adapters/copilot-logs/` | Turns a source directory into model call records. Knows nothing about SQL |
| `src/collect.ts` | One pass: skips unchanged logs, reads the rest and saves them |
| `src/config.ts` | Sources and file locations |
| `src/cli.ts` | `collect` and `totals` commands |
| `src/totals-table.ts` | The totals as text |

### Record identity

`request:<serviceRequestId>`, or `event:<eventId>` when there is no request ID.
The session is left out, so that a copied session is still stored once; event IDs
are UUIDs. It is the primary key, and saving uses `ON CONFLICT DO NOTHING`.
The request ID is also kept in its own column, to join telemetry later. Alternative:
match on session, tokens and credits, which is needed only for the database.

### Only an allow-list of fields is read

The adapter copies named fields out of each event and drops the rest. Errors are
built from the file path, line number and a fixed reason. The message of
`JSON.parse` quotes its input, so it is never printed or logged.

### Schema

`model_call` holds the records. Credits are stored as `nano_aiu` (`BIGINT`,
`NULL` when unknown), times as integer seconds. `log_file` holds the read state.
The view `usage_call` adds `month` and `credits`; `totals` and later Grafana read
it, so date arithmetic stays in the view.

### Skipping unchanged logs

A log is skipped when its size, modification time and source start time match the
last successful read. Otherwise it is read whole, line by line, and duplicates
are ignored by key. `collect --full` reads everything. Alternative: remember a
byte offset, which is more state for little gain at this size.

A log with an error gets no read state, so it is read again.

### Which account a record belongs to

The configuration decides: the user lists the directories of the tracked account,
with a start time for one that changed account. Nothing in a record is used to
guess it. Alternative: ask GitHub, which gives the account of a login today and
not of a past call.

### Files and locations

| What | On the host | In the collector container |
|---|---|---|
| Configuration (JSON, optional) | `$XDG_CONFIG_HOME/agent-usage-observability/` | read-only |
| Database (`usage.db`) | `$XDG_DATA_HOME/agent-usage-observability/` | read-write |
| CLI session logs | `~/.copilot/session-state` | read-only, at the default CLI home |

Both locations can be overridden. The database gets a directory of its own,
readable by the owner only, and Grafana is given that directory, read-only.

### Containers

`compose.yaml` runs two services
([ADR-0009](../../../../docs/adr/adr-0009-run-the-collector-and-grafana-in-podman.md)):

- **collector**: a `node` slim image with the sources copied in, running
  `collect --every 5m`. No network, a read-only root filesystem and no
  capabilities. Its user is root inside a rootless container, which is the
  host user, so it can read Copilot's owner-only files.
- **grafana**: on `127.0.0.1`, port 3300 unless `GRAFANA_PORT` is set, with the SQLite plugin at a pinned version and
  the data source provisioned. It
  answers only to that address, so that a web page cannot reach it by DNS
  rebinding. Usage reporting and update checks are off, so
  that it sends nothing off the machine. It
  runs as user 0, the host user, to read the data directory, and downloads the
  plugin from grafana.com when it is not yet installed. The apps Grafana would
  otherwise download as well are disabled.

What outlives a container:

| Data | Kept in | Removed by |
|---|---|---|
| Usage records and read state | The host directory above, bind-mounted | Only deleting the files |
| Grafana's own database: what was made in its UI | A named volume | `podman-compose down -v`, `podman volume rm` |
| Data source, and later dashboards and alert rules | Files in the repository, provisioned | Not by containers |

The usage records are on a bind mount, not a volume, because they can be the only
copy. Grafana's state is on a volume, which handles its user's ownership.

The committed file mounts only the CLI home. Other sources are added in
`compose.override.yaml`, which Git ignores, and in the configuration with their
path in the container. Image versions are pinned.

Only `session-state` is mounted from a Copilot directory, so sign-in data and the
session database stay out of reach.

When `collect --every` cannot start, it waits for the interval before it exits,
because Podman restarts an exited container with no delay.

`collect --every` runs a pass at once and then at the interval, keeps going after
a failed pass and stops on `SIGTERM`. Alternative: systemd inside the container,
which needs a larger image.

After a reboot, `restart: always` and the user's `podman-restart.service` start
the containers, so no unit of our own is needed.

### Tooling

Node.js 26 runs the sources directly
([ADR-0007](../../../../docs/adr/adr-0007-write-the-application-in-typescript.md)).
`node:test` for tests and `tsc --noEmit` for types. Tests write their own made-up
logs into temporary directories: `.gitignore` excludes `*.jsonl`, and no fixture
is copied from a real session.

## Risks / Trade-offs

- [Grafana cannot read the database from a read-only mount] → Test it first, with made-up data, before the schema is built on.
- [The log format changes without a new version number] → Required fields are checked, and monthly totals are compared with GitHub's figure.
- [A session is deleted before it is collected] → Usage since the last pass is lost, up to about 5 minutes of it.
- [Grafana's user cannot read the owner-only data directory] → The first test settles which user it runs as.
- [A pass keeps failing unnoticed] → Accepted for now; an alert on stopped collection is a later change.
- [The containers do not come back after a reboot] → Needs lingering and `podman-restart.service`, both documented and checked.
- [A source start time is set wrong] → Records already stored stay. Set it before the first run.
- [A configured directory holds sessions of another account] → They are counted. The configuration documentation says so.

## Open Questions

None. GitHub's month is the UTC calendar month: its reset date is 00:00 UTC on the
1st, and the first
[comparison](../../../../docs/research/copilot-data-sources.md#local-totals-against-githubs-figure)
of totals was within 1%.
