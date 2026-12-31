---
title: "ADR-0006: Read usage from the session logs first"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "data-source", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0006: Read usage from the session logs first

## Status

**Accepted**

## Context

The Copilot CLI home holds usage in two places: the session logs
(`session-state/<session>/events.jsonl`) and the database `session-store.db`.
The [data source spike](../research/copilot-data-sources.md) found that:

- The logs cover sessions that the database misses, those of SDK clients, and
  their records carry a service request ID that matches telemetry.
- The database goes back further. Usage records appear in the logs from October
  2026, and in the database from July.

Importing history is not needed now.

## Decision

The first implementation reads usage from the session logs. It does not read
`session-store.db`. The database stays a candidate source for later, for history
and for checking totals.

A log adapter must read two event types:

- `session.usage_record`, for model calls.
- `session.compaction_complete`, for context compaction calls, which have no
  usage record.

## Consequences

### Positive

- **POS-001**: One format to read, the same for the CLI, the VS Code agent host and SDK apps.
- **POS-002**: No merging of records that lack a shared ID.

### Negative

- **NEG-001**: Usage from before the logs recorded it is not imported.
- **NEG-002**: A change in the log format has no second source to reveal the gap. Comparing monthly totals with GitHub's figure is the check.
- **NEG-003**: Usage removed by deleting a session before it was collected is lost, as it also would be from the database.

## Alternatives Considered

### Read the database only

- **ALT-001**: **Description**: Query `assistant_usage_events`, one row per model call.
- **ALT-002**: **Rejection Reason**: Misses SDK client sessions and has no request ID.

### Read both and merge

- **ALT-003**: **Description**: Logs for current usage, database for history and gaps.
- **ALT-004**: **Rejection Reason**: Needs matching on session, tokens and credits, for history that is not needed yet.

## Implementation Notes

- **IMP-001**: Read only the usage fields. The same files hold conversation content ([ADR-0004](adr-0004-do-not-store-conversation-content.md)).
- **IMP-002**: Fail visibly on an unknown format, and on a line that cannot be read.
- **IMP-003**: When the database is added, match it to stored records so no call is counted twice.

## References

- **REF-001**: [ADR-0003](adr-0003-event-store-as-source-of-truth.md)
- **REF-002**: [Data source spike](../research/copilot-data-sources.md)
