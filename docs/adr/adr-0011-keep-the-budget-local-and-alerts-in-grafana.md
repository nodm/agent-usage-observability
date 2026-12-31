---
title: "ADR-0011: Keep the budget local and alerts in Grafana"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "alerts", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0011: Keep the budget local and alerts in Grafana

## Status

**Accepted**

## Context

The user is to be warned before a monthly AI credit budget runs out. The account
may report no limit, so the budget is a figure of the user's own, and the
repository is public, so it cannot hold it. Alert rules need that figure as well
as the dashboard. Usage data is not sent off the machine.

## Decision

The budget is an optional setting in the local configuration. The collector saves
it in the database when it starts, and database views compare the current UTC
month with it.

Alerts are Grafana-managed rules, provisioned from files in the repository, at
70% and 90% of the budget. They are shown in Grafana only: no contact point or
notification policy is configured, and SMTP is off.

## Consequences

### Positive

- **POS-001**: The budget is set in one place, and the dashboard and the alerts read the same definition of what has been used.
- **POS-002**: No usage figure leaves the machine, and no notification credentials are needed.

### Negative

- **NEG-001**: An alert is seen only when the user looks at Grafana.
- **NEG-002**: A changed budget needs the collector restarted.
- **NEG-003**: The thresholds change only by changing the rule file.

## Alternatives Considered

### A dashboard variable

- **ALT-001**: **Description**: The budget as a text box on the dashboard, as in the earlier prototype.
- **ALT-002**: **Rejection Reason**: Alert rules cannot read it.

### An environment variable for Grafana

- **ALT-003**: **Description**: The number passed to Grafana and written into the rule queries.
- **ALT-004**: **Rejection Reason**: A second place to configure, and the number would be in the queries and not in the data.

### Email or chat notifications

- **ALT-005**: **Description**: A Grafana contact point for email or a chat service.
- **ALT-006**: **Rejection Reason**: Sends a usage figure off the machine.

## Implementation Notes

- **IMP-001**: A rule over an empty value fires, so the rule queries return no row without a budget, and "no data" counts as normal.
- **IMP-002**: Checked on 2026-12-31 with made-up data and Grafana 13.4.1: its default notification policy sends to a contact point with no integrations.

## References

- **REF-001**: [ADR-0008](adr-0008-store-records-in-sqlite.md)
- **REF-002**: [ADR-0009](adr-0009-run-the-collector-and-grafana-in-podman.md)
