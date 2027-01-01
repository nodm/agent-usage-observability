# Spec Delta

## ADDED Requirements

### Requirement: Every tool call is recorded
The system SHALL store one record for each tool call in a log: source, session,
agent, tool, MCP server if any, start time, outcome and duration. The outcome is
ok, failed, denied or rejected, or unknown while the call has not ended.

#### Scenario: Finished call
- **WHEN** a log holds the start and the successful end of a tool call
- **THEN** one record with outcome ok and the time between them is stored

#### Scenario: Denied call
- **WHEN** a tool call ends because permission was denied
- **THEN** its outcome is denied

#### Scenario: Unfinished call
- **WHEN** a tool call has started and has no end
- **THEN** it is stored with its outcome and duration unknown

#### Scenario: Call that finishes later
- **WHEN** an unfinished call has ended at a later collection
- **THEN** the same record gets its outcome and duration

#### Scenario: End without a start
- **WHEN** a log holds the end of a call whose start it does not hold
- **THEN** nothing is stored for it and no error is reported

### Requirement: Permission waiting is recorded apart
The system SHALL record for each tool call how long it waited for permission, so
that this time can be told apart from the time the tool ran.

#### Scenario: Call that waited
- **WHEN** permission was asked and answered during a tool call
- **THEN** the record holds that time as waiting

#### Scenario: Call that did not ask
- **WHEN** no permission was asked for a tool call
- **THEN** its waiting time is zero

### Requirement: Every sub-agent run is recorded
The system SHALL store one record for each sub-agent run in a log: source,
session, agent, name, model if reported, start time, outcome and duration. The
outcome is ok, failed or cancelled, or unknown while the run has not ended.

#### Scenario: Finished run
- **WHEN** a log holds the start and the end of a sub-agent run
- **THEN** one record with its name, outcome and duration is stored

#### Scenario: Calls of a run
- **WHEN** a sub-agent made model calls and tool calls
- **THEN** they can be found from the record of its run

### Requirement: Tool and sub-agent records hold no content
The system MUST NOT store or print tool arguments, tool results, permission
requests, sub-agent descriptions or error messages.

#### Scenario: Log with content
- **WHEN** a log whose tool and sub-agent events hold content is collected
- **THEN** the database holds none of it

#### Scenario: Damaged tool event
- **WHEN** a tool or sub-agent event lacks a required field
- **THEN** it is reported with file, line number and reason, and no text from the line

### Requirement: An upgrade fills in earlier sessions
The system SHALL read every log again after upgrading a database from a version
without tool and sub-agent records.

#### Scenario: Session collected before the upgrade
- **WHEN** a newer version first collects a session that was collected before
- **THEN** its tool calls and sub-agent runs are stored and no model call is added twice
