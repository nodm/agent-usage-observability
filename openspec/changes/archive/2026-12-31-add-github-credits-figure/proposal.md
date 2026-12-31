## Why

The local total runs slightly below GitHub's own figure, because not all usage
reaches the session logs. The budget alerts can therefore fire late, and the
dashboard cannot show by how much.

## What Changes

- A new command fetches the credits used this month from GitHub, through the
  user's `gh` login, every minute. It runs on the host as a systemd user
  service that the user installs.
- A new optional setting names the GitHub host and login to fetch for. Without
  it, nothing is requested.
- Alerts, and the dashboard's percentage and remainder, count GitHub's figure
  when it is current, and the local total otherwise.
- The dashboard shows GitHub's figure, when it was fetched, and the difference
  from the local total.
- The collector reads the logs every minute instead of every 5, so that the two
  figures are of about the same age.
- The database is upgraded in place.
- The collector keeps having no network access and no credentials.

## Capabilities

### New Capabilities

- `github-usage-figure`: fetching and keeping GitHub's total of credits used.

### Modified Capabilities

- `budget-alerting`: which figure the alerts count.
- `usage-reporting`: the dashboard shows GitHub's figure and counts it against
  the budget.
- `copilot-usage-collection`: the collector's interval.

The first change, `add-credits-dashboard-and-budget-alert`, created these two and
has to be archived before this one.

## Impact

- The storage module: schema version 3.
- The configuration and the command line.
- A service file in the repository, the dashboard, README, architecture and a new
  ADR. The host needs Node.js 26, `gh` and systemd.
- A request to the GitHub host every minute, to an **undocumented** endpoint
  that may change without notice
  ([research](../../../../docs/research/copilot-data-sources.md)).

## Out of scope

- GitHub figures by day, model or source. It gives a total only.
- The billing APIs and the Copilot SDK quota call.
- A history of GitHub's figure.
- More than one account.
- Notifications, and an alert for a fetch that has stopped working.
