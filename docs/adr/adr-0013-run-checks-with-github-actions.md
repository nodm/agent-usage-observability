---
title: "ADR-0013: Run checks with GitHub Actions"
status: "Accepted"
date: "2027-01-01"
authors: "Project maintainer"
tags: ["process", "ci", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0013: Run checks with GitHub Actions

## Status

**Accepted**

## Context

The tests, the type check and the OpenSpec validation ran only when someone
remembered to run them, so a pull request showed nothing about them. The
collector image was built only on the maintainer's machine. The repository is
public and hosted on GitHub.

## Decision

GitHub Actions runs the checks on every pull request and on `main`: the tests,
the type check, `openspec validate --all`, and a build of the collector image
that then starts the program in it.

The workflow can only read the repository, uses no secrets, and pins each action
to a commit.

## Consequences

### Positive

- **POS-001**: Each pull request shows whether the checks pass, on a clean machine.
- **POS-002**: A change that breaks the image is found before it reaches a machine with real data.

### Negative

- **NEG-001**: Pinned actions and the Node.js version are updated by hand.
- **NEG-002**: The containers are not run together, so Grafana and the mounts are not checked.
- **NEG-003**: A failing check does not block a merge unless the branch rules on GitHub require it.

## Alternatives Considered

### Hooks before commit or push

- **ALT-001**: **Description**: Run the checks from Git hooks on the developer's machine.
- **ALT-002**: **Rejection Reason**: They can be skipped, need setup per clone, and show nothing on a pull request.

### Run the whole stack

- **ALT-003**: **Description**: Also start both containers and query Grafana.
- **ALT-004**: **Rejection Reason**: Slow, and downloads a plugin on each run. The dashboard queries are already tested against the database.

## Implementation Notes

- **IMP-001**: The workflow is `.github/workflows/checks.yml`.
- **IMP-002**: The Node.js version is the one in the `Containerfile`; change both together.
- **IMP-003**: A ruleset on `main`, set on GitHub and not in this repository,
  requires both jobs to pass. It names them, so rename a job there too.

## References

- **REF-001**: [ADR-0009](adr-0009-run-the-collector-and-grafana-in-podman.md)
