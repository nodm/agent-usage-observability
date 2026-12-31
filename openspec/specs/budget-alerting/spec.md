# budget-alerting Specification

## Purpose

Lets the user set a monthly AI credit budget and see an alert before the month's
usage uses it up.

## Requirements

### Requirement: The budget is a local setting
The system SHALL take the monthly budget, in AI credits, from an optional setting
in the user's configuration. A change SHALL take effect when the collector next
starts.

#### Scenario: Budget set
- **WHEN** the configuration holds a budget and the collector starts
- **THEN** usage is compared with that budget

#### Scenario: Budget removed
- **WHEN** the budget is removed from the configuration and the collector starts
- **THEN** there is no budget, and the earlier value is not used

#### Scenario: Invalid budget
- **WHEN** the budget is not a number above zero
- **THEN** the system says what is wrong, stores nothing and exits with a failure

### Requirement: Alerts when the budget is running out
The system SHALL raise one alert when the AI credits counted for the current UTC
month reach 70% of the budget, and another when they reach 90%.

#### Scenario: Below both thresholds
- **WHEN** the month's credits are below 70% of the budget
- **THEN** neither alert is firing

#### Scenario: First threshold
- **WHEN** usage brings the month to 70% of the budget or more, but below 90%
- **THEN** the 70% alert is firing within about 3 minutes, and the 90% alert is not

#### Scenario: Second threshold
- **WHEN** the month's credits reach 90% of the budget
- **THEN** both alerts are firing

#### Scenario: New month
- **WHEN** a new UTC month begins
- **THEN** the alerts of the month before stop firing

### Requirement: No alert without something to compare
The system SHALL NOT raise a budget alert, or report a failure, when there is no
budget or no usage in the current month.

#### Scenario: No budget
- **WHEN** no budget is set
- **THEN** neither alert is firing or in error

#### Scenario: No usage yet
- **WHEN** a budget is set, the month has no records and GitHub has reported no usage
- **THEN** neither alert is firing or in error

### Requirement: Alerts stay on the machine
The system SHALL show alerts in Grafana and MUST NOT send them, or any usage
figure, off the machine.

#### Scenario: Alert fires
- **WHEN** a budget alert starts firing
- **THEN** its state is visible in Grafana, and no message is sent anywhere

### Requirement: GitHub's figure is counted when current
The system SHALL count GitHub's figure as the month's credits when it was fetched
in the last 10 minutes, in the current UTC month, for a period that has not
ended. Otherwise it SHALL count the known credits of the collected records.

#### Scenario: Current figure
- **WHEN** a current figure from GitHub is higher than the local total
- **THEN** GitHub's figure is compared with the budget

#### Scenario: Old figure
- **WHEN** the figure was fetched more than 10 minutes ago
- **THEN** the local total is compared with the budget

#### Scenario: Month not yet reset at GitHub
- **WHEN** a figure fetched in a new month still belongs to the period that ended
- **THEN** it is not counted
