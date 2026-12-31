---
title: "ADR-0012: Fetch GitHub's figure from the host, with gh"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "data", "security", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0012: Fetch GitHub's figure from the host, with gh

## Status

**Accepted**

## Context

The total from the session logs runs slightly below GitHub's own, so budget
alerts can fire late. An undocumented endpoint gives GitHub's total for the
signed-in user, and needs a token. The collector has no network access and no
credentials ([ADR-0009](adr-0009-run-the-collector-and-grafana-in-podman.md)).
The token of a `gh` login can do much more than read a quota.

## Decision

A `quota` command runs on the host, as a systemd user service that the user
installs, and asks `gh` for the figure every minute. It keeps the credits used,
the reset date and the time, and checks that the answer is for the configured
login. The token stays with `gh`.

The dashboard and the alerts count GitHub's figure when it was fetched in the
last 10 minutes, and the local total otherwise.

The collector also reads the logs every minute, which replaces the 5 minutes of
ADR-0009, so that the two totals are of about the same age.

## Consequences

### Positive

- **POS-001**: Usage that the logs miss counts against the budget.
- **POS-002**: No token is copied or created, and the collector stays confined.
- **POS-003**: Without the setting, nothing is asked of GitHub.

### Negative

- **NEG-001**: The endpoint may change without notice.
- **NEG-002**: A second thing to install, which needs systemd and Node.js on the host and runs from the checkout, not from an image.
- **NEG-003**: The service has the user's full access, unlike the collector.
- **NEG-004**: GitHub gives a total only, so the breakdowns stay local.

## Alternatives Considered

### The collector with network access and a token

- **ALT-001**: **Description**: The collector fetches the figure itself.
- **ALT-002**: **Rejection Reason**: Gives up its confinement.

### A second container with a token

- **ALT-003**: **Description**: A container with network access and a copy of the token.
- **ALT-004**: **Rejection Reason**: Copies a token that can do much more than read a quota.

### The Copilot SDK quota call

- **ALT-005**: **Description**: `account.getQuota`, with the Copilot login.
- **ALT-006**: **Rejection Reason**: It reported nothing used for an enterprise account.

## Implementation Notes

- **IMP-001**: The answer holds account details. Only the named values are copied out, and no message quotes it.
- **IMP-002**: Checked on 2026-12-31: a systemd user unit can call the endpoint with a `gh` login kept in `hosts.yml`, and GitHub marks the answer as cacheable for 60 seconds.

## References

- **REF-001**: [ADR-0009](adr-0009-run-the-collector-and-grafana-in-podman.md)
- **REF-002**: [ADR-0011](adr-0011-keep-the-budget-local-and-alerts-in-grafana.md)
- **REF-003**: [Data source research](../research/copilot-data-sources.md)
