## ADDED Requirements

### Requirement: A dashboard shows the current month
The system SHALL provide a dashboard, present without setup by hand, that shows
the known AI credits of the current UTC month: in total, per UTC day, per model
and per source. It SHALL show calls, credits and tokens, in millions, per model.

#### Scenario: First start
- **WHEN** the user starts the containers and opens Grafana
- **THEN** the dashboard is there

#### Scenario: Records in two months
- **WHEN** records exist in the current month and in an earlier one
- **THEN** only those of the current month are counted

#### Scenario: Nothing this month
- **WHEN** the current month has no records
- **THEN** the dashboard shows no credits used, without an error

### Requirement: The dashboard compares usage with the budget
The system SHALL show on the dashboard the percentage of the budget used, the
credits remaining and the state of each budget alert.

#### Scenario: Budget set
- **WHEN** a budget is set
- **THEN** the percentage used and the credits remaining are shown

#### Scenario: Over budget
- **WHEN** the month's credits exceed the budget
- **THEN** the percentage is above 100 and the credits remaining are below zero

#### Scenario: No budget
- **WHEN** no budget is set
- **THEN** the dashboard says so instead of showing a percentage or a remainder

### Requirement: The dashboard shows how complete its figures are
The system SHALL show on the dashboard the number of this month's calls with
unknown AI credits and the time of the newest recorded call.

#### Scenario: Calls without credits
- **WHEN** the month holds calls with unknown credits
- **THEN** their number is shown with the totals that leave them out

#### Scenario: Old data
- **WHEN** nothing has been collected for some days
- **THEN** the time of the newest recorded call shows it
