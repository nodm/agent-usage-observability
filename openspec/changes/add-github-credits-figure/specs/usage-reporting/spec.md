## ADDED Requirements

### Requirement: The dashboard shows GitHub's figure
The system SHALL show on the dashboard GitHub's figure for the current month,
when it was fetched, and the difference between it and the local total.

#### Scenario: Figure fetched
- **WHEN** a figure has been fetched this month
- **THEN** it is shown with its fetch time and the difference

#### Scenario: Not configured
- **WHEN** no figure was ever fetched
- **THEN** the dashboard says so, without an error

## MODIFIED Requirements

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
