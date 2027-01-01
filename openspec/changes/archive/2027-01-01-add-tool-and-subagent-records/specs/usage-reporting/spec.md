# Spec Delta

## ADDED Requirements

### Requirement: A dashboard shows tool use
The system SHALL provide a dashboard, present without setup by hand, that shows
for the current UTC month, per source and tool and per MCP server: calls, failed calls,
denied or rejected calls and running time without permission waiting. It SHALL
show the total time spent waiting for permission.

#### Scenario: Tools used
- **WHEN** the current month holds tool calls
- **THEN** each tool is shown with its calls, failures and running time

#### Scenario: Same name in two sources
- **WHEN** two sources hold calls of a tool with the same name
- **THEN** each source has its own row

#### Scenario: Unfinished calls
- **WHEN** a tool call has no outcome
- **THEN** it counts as a call, not as a failure, and adds no running time

#### Scenario: Nothing this month
- **WHEN** the current month has no tool calls
- **THEN** the dashboard shows none, without an error

### Requirement: A dashboard shows sub-agent use
The system SHALL show on that dashboard, per source and sub-agent name and for
the current UTC month: runs, failed runs, duration, tool calls and known AI credits, with the
number of model calls whose credits are unknown.

#### Scenario: Sub-agents used
- **WHEN** the current month holds sub-agent runs with model calls
- **THEN** each name is shown with its runs and the credits of those calls

#### Scenario: Calls without credits
- **WHEN** a run holds a model call with unknown credits
- **THEN** the number of such calls is shown beside the credits

### Requirement: The Copilot dashboards are grouped
The system SHALL put the Copilot dashboards and budget alerts in one folder named
Copilot, and each of those dashboards SHALL offer a way to open the others.

#### Scenario: Moving between dashboards
- **WHEN** the user has one Copilot dashboard open
- **THEN** the other can be opened from it

#### Scenario: Existing installation
- **WHEN** an installation with the earlier folder is upgraded by the documented steps
- **THEN** the dashboards and alert rules are in the Copilot folder
