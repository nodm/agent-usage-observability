## 1. The unproven assumptions

- [x] 1.1 With made-up data and a throwaway view, provision a rule and an alert list panel: verify that the rule fires, that no value counts as normal and that the panel shows both states; record what was found in the design and stop for a decision if it fails
- [x] 1.2 With that rule firing and SMTP off, verify from Grafana's log and settings that nothing is sent; record the result and stop for a decision if it fails

## 2. Store

- [x] 2.1 Upgrade the schema to version 2 on open; verify with tests that a version 1 database keeps its records and monthly totals, and that an empty one and a version 2 one open correctly
- [x] 2.2 Add saving and clearing the budget; verify with tests
- [x] 2.3 Add the UTC day and the `current_month_call` and `budget_status` views; verify with tests for an earlier month, the month boundary, no records, no budget, unknown credits and usage over the budget

## 3. Configuration and collector

- [x] 3.1 Read `monthlyCreditBudget` from the configuration; verify with tests for a valid value, none and invalid values
- [x] 3.2 Make `collect`, with and without `--every`, save the budget at start; verify with tests that run the command, including removing the setting
- [x] 3.3 Document the setting in the README with a made-up value; verify the example is accepted by the configuration tests

## 4. Dashboard and alerts

- [x] 4.1 Add the dashboard file, its provisioning and its mount; verify with made-up data that every panel of the usage reporting spec shows the expected figure, with no records, no budget and over budget too
- [x] 4.2 Add the two alert rules, their mount and the SMTP setting; verify with made-up data each scenario of "Alerts when the budget is running out" except the month change, which the view tests cover, and of "No alert without something to compare"
- [x] 4.3 Record in an ADR that the budget is a local setting held in the database and that alerts stay in Grafana; verify it is in the ADR index
- [x] 4.4 Update the README (dashboard, alerts, what is not counted) and `docs/architecture.md` (status, shape, open questions); verify the documented commands run as written

## 5. Check against real usage

- [x] 5.1 Ask the user, then back up the database and rebuild the containers; verify the record count and monthly totals are unchanged
- [x] 5.2 Ask the user, then add the budget to the local configuration and restart the collector; verify the dashboard's month total matches `totals` and is close to the earlier prototype's figure, and that the alert states fit it
