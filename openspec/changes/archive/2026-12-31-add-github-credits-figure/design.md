## Context

See [proposal.md](proposal.md) for motivation and the specs for behaviour.

- The collector has no network access
  ([ADR-0009](../../../../docs/adr/adr-0009-run-the-collector-and-grafana-in-podman.md)).
- `GET /copilot_internal/user` holds
  `quota_snapshots.premium_interactions.credits_used`, `quota_reset_date_utc` and
  `login`. It is undocumented. Its figure has matched the one VS Code shows.
- The store is at schema version 2, with `budget_status` behind the dashboard and
  the alert rules.
- The collector rejects a setting it does not know.

## Goals / Non-Goals

**Goals:**

- The token stays with `gh`.
- One definition of the counted figure, in a view.

**Non-Goals:**

- Reconciling the difference between the two figures.

## Decisions

### Fetch on the host, with `gh`

A `quota` command runs `gh api --hostname <host> copilot_internal/user` and saves
three values through the storage module. `quota --every 1m` repeats as the
collector does, and runs as a systemd user service.

The service file in the repository holds no path of anyone's machine. The user
fills in the paths of the repository and of Node.js when installing it, since a
service does not see a `PATH` set up by a shell.

Alternatives: the collector with network access and a token, which gives up its
confinement; a second container with a copy of the token, which keeps everything
in Compose but copies a token that can do much more than read a quota.

### Both every minute

GitHub marks the answer as cacheable for 60 seconds, so asking more often gains
nothing. 60 requests an hour are about 1% of the 5,000 the host allowed when
checked. A collection pass with nothing new takes under a second.

### The account is checked, not selected

The answer's `login` must equal the configured one. `gh` uses its active account
for the host, so switching accounts stops the figure instead of changing it.
Alternative: read that account's token from `gh` and pass it on, which brings the
token into this application.

### Schema version 3

A `github_usage` table holds one row: fetch time, credits used and reset time.
`budget_status` is replaced. It gains GitHub's figure, its fetch time, whether it
is current, and `counted_credits`, from which the percentage and remainder are
now made. `used_credits` stays the local total. The alert rules do not change.

"Current" means fetched in the last 10 minutes and in this UTC month, with a
reset time still ahead.

### Nothing of the answer is printed

The answer is parsed in memory. A failure reports `gh`'s exit status and error
output, never its standard output, which holds the response body.

## Findings

Checked on 2026-12-31: a transient systemd user unit got the figure with the
login `gh` keeps in its `hosts.yml`, with no token in the service's environment.
A login kept in a keyring instead was not tried.

## Risks / Trade-offs

- [`gh` keeps the login in a keyring a service cannot open] → The service fails
  visibly, and the local total is counted.
- [The endpoint changes] → A missing field is an error, and the local total is
  counted again after 10 minutes. The dashboard says which figure is counted.
- [The host runs the checkout, the containers an image] → A version never lowers
  the schema; the README says to rebuild after updating.
- [A Node.js upgrade moves the binary] → The service fails visibly in the
  journal; the README says to install it again.
- [`gh` is signed in with broad rights] → No new token is made or copied.

## Migration Plan

Back up the database and rebuild the containers, so that the collector knows the
new setting. Then add the setting and install the service. To roll back, remove
the service and the setting, check out the earlier version and rebuild.
