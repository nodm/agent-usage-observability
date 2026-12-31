## Why

Usage is collected, but the only way to see it is the `totals` command, and
nothing warns before a monthly AI credit budget runs out.

## What Changes

- A new optional setting, the monthly AI credit budget, in the local
  configuration. The repository holds no value for it.
- A Grafana dashboard for the current UTC month:
  - Budget: percent used, credits used, credits remaining, alert state.
  - Breakdown: credits per day, per model and per source, and a table of calls,
    credits and tokens per model.
  - Data health: calls with unknown credits, and the time of the newest recorded
    call.
- Two alerts, when usage reaches 70% and 90% of the budget.
- Alerts are shown in Grafana only. Nothing is sent by email or chat, since that
  would send a usage figure off the machine.
- The dashboard and alert rules are files in the repository, provisioned into
  Grafana.
- An existing database is upgraded in place and keeps its records.

## Capabilities

### New Capabilities

- `budget-alerting`: the monthly credit budget, and the alerts raised against it.

### Modified Capabilities

- `usage-reporting`: adds a dashboard of the current month's usage.
- `copilot-usage-collection`: adds that records survive a database upgrade.

## Impact

- The storage module: a new schema version, a table for the budget and new views.
- The configuration and the `collect` command.
- New Grafana provisioning files, and mounts for them in `compose.yaml`.
- README, [architecture](../../../../docs/architecture.md) and a new ADR.
- No new dependencies and no new network access.

## Out of scope

- Email, chat or any other notification.
- GitHub's own quota figure, and forecasting when the budget will run out.
- Alerts for unusual spend or for stopped collection. Until the latter exists, a
  collector that has stopped leaves the total where it was, and no alert follows.
- Credits by agent: records hold an agent ID, not its name.
- Tool calls, latency, skills, traces, code changes, sandbox and VS Code Chat
  data.
- Dashboards for earlier months. `totals` still shows them.
