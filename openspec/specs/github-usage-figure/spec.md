# github-usage-figure Specification

## Purpose

Fetches GitHub's own total of AI credits used this month for one account, so that
usage the session logs miss is still counted against the budget.

## Requirements

### Requirement: Fetching is off until configured
The system SHALL request GitHub's figure only when the configuration names a
GitHub host and login.

#### Scenario: Not configured
- **WHEN** the configuration names no host and login
- **THEN** nothing is requested from GitHub

#### Scenario: Invalid setting
- **WHEN** the host is not a plain host name, or the login is missing
- **THEN** the system says what is wrong, requests nothing and exits with a failure

### Requirement: The figure is fetched repeatedly
The system SHALL be able to fetch the figure at a set interval until stopped, and
keep the credits used, the reset date and the time it was fetched.

#### Scenario: Successful fetch
- **WHEN** GitHub answers
- **THEN** the credits used, the reset date and the fetch time replace the earlier ones

#### Scenario: Failed fetch
- **WHEN** the request fails, or the answer lacks a field
- **THEN** the reason is reported, the earlier figure and its time are kept, and later fetches still happen

### Requirement: Only the configured account counts
The system MUST NOT keep a figure that belongs to another login than the
configured one.

#### Scenario: Another account is signed in
- **WHEN** the answer is for another login
- **THEN** nothing is stored and the mismatch is reported

### Requirement: Only the figure is kept
The system MUST NOT store any other part of GitHub's answer, and MUST NOT store
or print the answer or a token.

#### Scenario: Answer with account details
- **WHEN** GitHub's answer holds account details besides the figure
- **THEN** neither the database nor the output holds them
