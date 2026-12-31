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
