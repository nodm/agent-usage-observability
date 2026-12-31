---
title: "ADR-0009: Run the collector and Grafana in Podman containers"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "operations", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0009: Run the collector and Grafana in Podman containers

## Status

**Accepted**

## Context

A session that is deleted before it is collected takes its usage with it, so
collection has to happen without the user remembering it. Grafana reads the
store. The earlier prototype runs its services in rootless Podman and its
collection scripts on the host from a systemd timer.

The collector reads files in the user's home that only their owner can read.

## Decision

Run the collector and Grafana as two rootless Podman containers, described in a
`compose.yaml` and run with `podman-compose`.

The collector repeats its pass every 5 minutes in a loop of its own. It has no
network access, and of Copilot's data only the session logs are mounted,
read-only.

Removing containers loses no data. The database is in a directory on the host,
which both containers mount, and Grafana's own data is in a named volume.

## Consequences

### Positive

- **POS-001**: One command starts everything, on a fixed Node.js version.
- **POS-002**: The collector cannot change Copilot's data, see sign-in data or send anything.
- **POS-003**: The database stays an ordinary file on the host, to back up or migrate.

### Negative

- **NEG-001**: Each source needs a mount as well as its configuration.
- **NEG-002**: The image is rebuilt after a code change.
- **NEG-003**: A source that needs a login, such as GitHub's quota figure, will need credentials and network access passed in.

## Alternatives Considered

### The collector on the host, from a systemd user timer

- **ALT-001**: **Description**: A command that does one pass, started every 5 minutes.
- **ALT-002**: **Rejection Reason**: Depends on systemd and on the path of the installed Node.js, and runs with the user's full access.

### systemd inside the collector container

- **ALT-003**: **Description**: The same service and timer units, run by systemd as the container's main process.
- **ALT-004**: **Rejection Reason**: A larger image and more setup for one repeating command, and harder to run with Docker.

### Quadlet

- **ALT-005**: **Description**: Containers described as systemd units.
- **ALT-006**: **Rejection Reason**: Works only with Podman, and `compose.yaml` is already familiar from the prototype.

## Implementation Notes

- **IMP-001**: Root inside a rootless container is the host user, which is what lets the collector read the logs.
- **IMP-002**: Starting after a reboot needs lingering and the user's `podman-restart.service`.
- **IMP-003**: Removing volumes deletes what was made in Grafana's UI, so dashboards and alert rules are provisioned from files in the repository.
- **IMP-004**: Folders that reveal the user's work are listed in `compose.override.yaml`, which Git ignores.
- **IMP-005**: Checked on 2026-12-31 with Podman 5.7.0, `podman-compose` 1.5.0 and made-up files: a container with no network, a read-only root filesystem and no capabilities reads owner-only files from a read-only mount, cannot write to it, and writes a SQLite file owned by the host user. `podman-compose` adds the volumes of `compose.override.yaml` to those of `compose.yaml`.

## References

- **REF-001**: [ADR-0006](adr-0006-read-usage-from-session-logs-first.md)
- **REF-002**: [ADR-0008](adr-0008-store-records-in-sqlite.md)
