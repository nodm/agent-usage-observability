# usage-reporting Specification

## Purpose

Shows how much has been used, from the stored records, so that the user can see
AI credits spent per month and check them against GitHub's figure.

## Requirements

### Requirement: Monthly totals
The system SHALL show, for each month and source, the number of model calls,
the tokens and the AI credits. Months are calendar months in UTC.

#### Scenario: Records in two months
- **WHEN** the user asks for totals and records exist in two months
- **THEN** each month is shown with its totals per source and a total for the month

#### Scenario: Month boundary
- **WHEN** a call was made just before midnight UTC on the last day of a month
- **THEN** it counts towards that month, whatever the machine's time zone

#### Scenario: Nothing collected
- **WHEN** the user asks for totals before anything was collected
- **THEN** the system says that there are no records

### Requirement: Unknown credits are visible
The system SHALL show how many calls have unknown AI credits wherever a credit
total leaves them out.

#### Scenario: Some calls without credits
- **WHEN** a month holds calls with unknown credits
- **THEN** its total is shown with the number of calls it does not include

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
The system SHALL show on the dashboard the percentage of the budget used and the
credits remaining, from the same figure the alerts count, say which figure that
is, and show the state of each budget alert.

#### Scenario: Budget set
- **WHEN** a budget is set
- **THEN** the percentage used and the credits remaining are shown

#### Scenario: Over budget
- **WHEN** the month's credits exceed the budget
- **THEN** the percentage is above 100 and the credits remaining are below zero

#### Scenario: No budget
- **WHEN** no budget is set
- **THEN** the dashboard says so instead of showing a percentage or a remainder

#### Scenario: Figure goes old
- **WHEN** fetching has stopped working
- **THEN** the dashboard shows that the local total is now counted

### Requirement: The dashboard shows how complete its figures are
The system SHALL show on the dashboard the number of this month's calls with
unknown AI credits and the time of the newest recorded call.

#### Scenario: Calls without credits
- **WHEN** the month holds calls with unknown credits
- **THEN** their number is shown with the totals that leave them out

#### Scenario: Old data
- **WHEN** nothing has been collected for some days
- **THEN** the time of the newest recorded call shows it

### Requirement: The dashboard shows GitHub's figure
The system SHALL show on the dashboard GitHub's figure for the current month,
when it was fetched, and the difference between it and the local total.

#### Scenario: Figure fetched
- **WHEN** a figure has been fetched this month
- **THEN** it is shown with its fetch time and the difference

#### Scenario: Not configured
- **WHEN** no figure was ever fetched
- **THEN** the dashboard says so, without an error
