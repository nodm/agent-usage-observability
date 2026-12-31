---
title: "ADR-0010: Assign records to an account by source directory"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "data", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0010: Assign records to an account by source directory

## Status

**Accepted**

## Context

One Copilot account is tracked, and usage billed to other accounts is left out of
totals and budgets
([ADR-0002](adr-0002-start-with-github-copilot-for-one-local-developer.md)). An
app built on the Copilot SDK can be billed to another account than the CLI on the
same machine, and a directory can move from one account to another. A usage
record in a session log does not say which account was billed.

## Decision

The configured source directories decide which account a record belongs to. The
user lists the Copilot directories of the tracked account, each optionally from a
start time, and calls made before that time are left out. Nothing in a record is
used to guess the account.

## Consequences

### Positive

- **POS-001**: No network access or credentials are needed, so the collector can run without either.
- **POS-002**: It works for past calls, and the user can check the rule by reading the configuration.

### Negative

- **NEG-001**: Sessions of another account in a listed directory are counted.
- **NEG-002**: The user has to know which account each directory used, and when that changed.
- **NEG-003**: A record stored under a wrong start time stays stored.
- **NEG-004**: A directory that changes account more than once cannot be described.

## Alternatives Considered

### Ask GitHub

- **ALT-001**: **Description**: Look up the account of the directory's login.
- **ALT-002**: **Rejection Reason**: It gives the account of a login today, not the one a past call was billed to, and needs network access and credentials.

## Implementation Notes

- **IMP-001**: Start times are set before the first collection of a directory.
- **IMP-002**: Comparing monthly totals with GitHub's figure for the account shows whether the list is right.

## References

- **REF-001**: [ADR-0002](adr-0002-start-with-github-copilot-for-one-local-developer.md)
- **REF-002**: [ADR-0009](adr-0009-run-the-collector-and-grafana-in-podman.md)
