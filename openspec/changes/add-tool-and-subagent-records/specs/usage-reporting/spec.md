# Spec Delta

## ADDED Requirements

### Requirement: A dashboard shows tool use
The system SHALL provide a dashboard, present without setup by hand, that shows
for the current UTC month, per tool and per MCP server: calls, failed calls,
denied or rejected calls and running time without permission waiting. It SHALL
show the total time spent waiting for permission.

#### Scenario: Tools used
- **WHEN** the current month holds tool calls
- **THEN** each tool is shown with its calls, failures and running time

#### Scenario: Unfinished calls
- **WHEN** a tool call has no outcome
- **THEN** it counts as a call, not as a failure, and adds no running time

#### Scenario: Nothing this month
- **WHEN** the current month has no tool calls
- **THEN** the dashboard shows none, without an error

### Requirement: A dashboard shows sub-agent use
The system SHALL show on that dashboard, per sub-agent name and for the current
UTC month: runs, failed runs, duration, tool calls and known AI credits, with the
number of model calls whose credits are unknown.

#### Scenario: Sub-agents used
- **WHEN** the current month holds sub-agent runs with model calls
- **THEN** each name is shown with its runs and the credits of those calls

#### Scenario: Calls without credits
- **WHEN** a run holds a model call with unknown credits
- **THEN** the number of such calls is shown beside the credits
