## Context

See [proposal.md](proposal.md) for motivation and the specs for behaviour.

- The store is at schema version 1, and creates its schema only in an empty
  database. There is no upgrade path yet, and the database can be the only copy
  of usage from deleted sessions.
- Dashboards and alerts read views, and date arithmetic stays in the views
  ([ADR-0008](../../../../docs/adr/adr-0008-store-records-in-sqlite.md), which also
  records that an alert rule over a view evaluated and fired).
- Grafana has the database read-only. Only `provisioning/datasources` is mounted.
- Dashboards and alert rules are provisioned from files
  ([ADR-0009](../../../../docs/adr/adr-0009-run-the-collector-and-grafana-in-podman.md)).

## Goals / Non-Goals

**Goals:**

- One definition of "used this month" for the dashboard and the alerts.
- An upgrade that needs nothing from the user.

**Non-Goals:**

- A general migration tool.
- Editing the dashboard in Grafana. It changes by changing its file.

## Decisions

### The budget goes from the configuration into the database

The `collect` command saves `monthlyCreditBudget`, or its absence, when it
starts. The views can then compare usage with it.

Alternatives: a dashboard variable, which alert rules cannot read; an
environment variable for Grafana, which would put the number in the rule files'
queries and in a second place to configure.

### Views carry the logic

| View | Gives |
|---|---|
| `usage_call` | As now, plus the UTC day |
| `current_month_call` | The calls of the current UTC month |
| `budget_status` | Always one row: credits used, budget, remaining, percent used, calls with unknown credits, time of the newest call |

Panels and rules select from these and hold no date arithmetic. The thresholds,
70 and 90, are in the rule file.

### Upgrade on open

Opening the store reads the schema version inside a write transaction. An empty
database gets the whole schema, and version 1 gets the new table and views. Both
end at version 2. Nothing in `model_call` is rewritten.

Version 1 code opens a version 2 database without harm, since its table and view
columns remain, so rolling back needs no downgrade.

### Alert rules

Two Grafana-managed rules read `budget_status`, evaluated every minute with no
pending period. Without a budget their query returns no rows, and "no data"
counts as normal. A query that fails shows as an error.

No contact point or notification policy is configured. Grafana's default policy
has a contact point with nothing in it, and SMTP is set off explicitly as well.

### Dashboard

One provisioned dashboard in UTC, with the time picker hidden, because every
panel is for the current month. Days are labels taken from the view, so the
browser's time zone cannot move usage to another day. An alert list panel shows
the state of the two rules. Without a budget, the percentage and remainder panels
say "No budget set".

## Findings

Checked with made-up data, Grafana 13.4.1 and `frser-sqlite-datasource` 4.1.3:

- A rule over an empty (`NULL`) value **fires**. A rule whose query returns no
  rows stays normal. Rule queries must leave out a row without a value.
- The alert list panel shows firing and normal rules.
- The default notification policy sends to a contact point named `empty`, with
  no integrations. With rules firing, the only connections of a restarted
  Grafana were the incoming ones, and alerts went to its internal notifier.

## Risks / Trade-offs

- [A rule query returns an empty value and fires] → Both rules filter it out, and
  the no-budget scenario is checked in Grafana.
- [A later Grafana version has a default contact point that sends] → The version
  is pinned, and SMTP is off.
- [The upgrade damages the database] → One transaction, a test from a version 1
  database, and a backup before the real one is upgraded.
- [Grafana queries before the collector has upgraded the database] → Rules and
  panels show an error until the collector starts.
- [Collection stops and the total freezes] → The newest call time is on the
  dashboard. An alert for it is a later change.
- [Usage outside the configured directories is not counted] → Stated in the
  README, so that an alert is not read as GitHub's figure.
- [An alert is seen only when Grafana is open] → Accepted with Grafana-only
  alerts.

## Migration Plan

Back up the database, run `podman-compose down` and `podman-compose up -d
--build`, so that the containers get the new mounts, then add the budget to the
configuration and restart the collector. To roll back, check out the earlier
version and rebuild; the database stays as it is.
