---
title: "ADR-0003: Use an event store as the source of truth"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "storage", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0003: Use an event store as the source of truth

## Status

**Accepted**

## Context

An earlier prototype sent OpenTelemetry to Prometheus, Loki and Tempo, with
Grafana on top. Counters reset when the collector restarted, history from before
collection could not be added, and monthly AI credits had to come from a separate
script reading Copilot's local database.

The [data source spike](../research/copilot-data-sources.md) found that credits
and history are in local files, that live telemetry and local records of the same
model call share an ID, and that VS Code Chat telemetry carries no credits. No
single source is complete.

## Decision

Store one record per model call and per tool call in a SQL database owned by this
project. Source adapters fill it from telemetry, local files and GitHub APIs, and
merge records that describe the same call. Dashboards and alerts query this
database, with Grafana as the first user interface.

The database engine and the implementation language are separate decisions.

## Consequences

### Positive

- **POS-001**: Totals do not depend on a process staying up, and history can be backfilled.
- **POS-002**: The same call from two sources is counted once.
- **POS-003**: A new agent adds adapters without changing dashboards.

### Negative

- **NEG-001**: More code to write and maintain than configuring off-the-shelf components.
- **NEG-002**: The adapters depend on undocumented local formats.
- **NEG-003**: Trace views that Tempo gives for free need their own queries, or Tempo kept alongside.

## Alternatives Considered

### Port the prototype's stack

- **ALT-001**: **Description**: OpenTelemetry Collector, Prometheus, Loki, Tempo, Grafana and the scripts.
- **ALT-002**: **Rejection Reason**: Keeps the reset and backfill limits, and splits one call over four stores.

### Own application with its own user interface

- **ALT-003**: **Description**: The same event store with a custom web frontend and alerting.
- **ALT-004**: **Rejection Reason**: Much more work before anything useful is visible. It stays possible later.

## Implementation Notes

- **IMP-001**: Join CLI and SDK telemetry to session logs on the service request ID.
- **IMP-002**: Check monthly credit totals against GitHub's own figure.

## References

- **REF-001**: [ADR-0002](adr-0002-start-with-github-copilot-for-one-local-developer.md)
- **REF-002**: [Data source spike](../research/copilot-data-sources.md)
