---
title: "ADR-0008: Store records in SQLite, behind a storage module"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "storage", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0008: Store records in SQLite, behind a storage module

## Status

**Accepted**

## Context

[ADR-0003](adr-0003-event-store-as-source-of-truth.md) chose a SQL event store and
left the engine open. The first iteration is one developer on one machine, with
thousands of model calls a month, and Grafana must be able to read the store.

PostgreSQL may be wanted later, for example when several machines write to one
store.

## Decision

Use SQLite, through the `node:sqlite` module built into Node.js, and build so that
PostgreSQL can replace it:

- One storage module holds all SQL and the database driver. Its interface is
  asynchronous and deals in records.
- SQL that both engines accept is preferred. Values that can exceed 32 bits are
  declared `BIGINT`.
- Dashboards and alerts read database views, not tables. Date arithmetic that
  differs between engines stays in the views.
- Times are stored as integer seconds since 1970, UTC.
- Tests use the module's interface only.

No PostgreSQL code is written until it is needed.

## Consequences

### Positive

- **POS-001**: No database server to run, and the store is one file.
- **POS-002**: Switching leaves the source adapters unchanged.

### Negative

- **NEG-001**: Grafana needs a community plugin and access to the file.
- **NEG-002**: Switching still means a new storage module and views, a data copy, and checking every dashboard query and alert rule.
- **NEG-003**: `node:sqlite` is a release candidate.
- **NEG-004**: The store can be the only copy of usage from deleted sessions, so it needs backing up.

## Alternatives Considered

### PostgreSQL

- **ALT-001**: **Description**: A PostgreSQL server in a container, read by Grafana's built-in data source.
- **ALT-002**: **Rejection Reason**: A server to run and upgrade, with no benefit for one writer on one machine.

### DuckDB

- **ALT-003**: **Description**: A DuckDB file read by the MotherDuck Grafana plugin.
- **ALT-004**: **Rejection Reason**: The file cannot be written while Grafana has it open, and the plugin is unsigned.

## Implementation Notes

- **IMP-001**: Keep the default rollback journal, so that Grafana can mount the data directory read-only. This has to be tested before dashboards are built on it.
- **IMP-002**: Switching is done with a one-off copy from the old store, not by re-reading logs.
- **IMP-003**: Checked on 2026-12-31 with made-up data, Grafana 13.4.1 and `frser-sqlite-datasource` 4.1.3. From a read-only mount, Grafana queried a view while another container kept writing, with no failed query or write, and an alert rule over it evaluated and fired. The plugin refused a write.
- **IMP-004**: Grafana runs as user 0, which in a rootless container is the host user and so can read the owner-only data directory. Writer and reader both set a busy timeout.

## References

- **REF-001**: [ADR-0003](adr-0003-event-store-as-source-of-truth.md)
- **REF-002**: https://github.com/fr-ser/grafana-sqlite-datasource
- **REF-003**: https://nodejs.org/api/sqlite.html
- **REF-004**: https://github.com/motherduckdb/grafana-duckdb-datasource
