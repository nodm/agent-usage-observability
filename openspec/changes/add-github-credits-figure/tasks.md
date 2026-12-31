## 1. The unproven assumption

- [x] 1.1 Ask the user, then check that a transient systemd user unit can call the endpoint with the stored `gh` login, printing only the credits used; record the result in the design and stop for a decision if it fails

## 2. Store

- [x] 2.1 Add schema version 3 with the `github_usage` table and saving the figure; verify with tests that a version 2 database keeps its records and budget
- [x] 2.2 Replace `budget_status`; verify with tests each scenario of "GitHub's figure is counted when current", and no figure at all

## 3. Command and configuration

- [x] 3.1 Read the host and login setting; verify with tests for a valid one, none and invalid ones
- [x] 3.2 Add `quota` with `--every`; verify with tests against a made-up `gh` that it saves the figure, rejects another login, keeps the old figure on failure and prints nothing of the answer
- [x] 3.3 Document the setting in the README with made-up values; verify the example is accepted by the configuration tests

- [x] 3.4 Make the packaged collector collect every minute and update the README; verify with a throwaway container on made-up logs that passes are a minute apart

## 4. Dashboard and service

- [x] 4.1 Add GitHub's figure, its fetch time, the difference and the counted figure to the dashboard; verify with made-up data in a throwaway Grafana, checking its mount sources before it starts
- [x] 4.2 Add the service file and document installing and removing it; verify the documented commands with a made-up `gh` under a temporary unit name
- [x] 4.3 Record in an ADR where the figure is fetched and why, and the one-minute interval; verify it is in the ADR index
- [x] 4.4 Update the README and `docs/architecture.md`, including the open question about authentication; verify the documented commands run as written

## 5. Check against real usage

- [x] 5.1 Ask the user, then back up the database and rebuild the containers; verify records and monthly totals are unchanged
- [ ] 5.2 Ask the user, then add the setting and install the service; verify the dashboard's GitHub figure matches the one VS Code shows
