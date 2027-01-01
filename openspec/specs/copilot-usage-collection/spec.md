# copilot-usage-collection Specification

## Purpose

Reads the session logs that GitHub Copilot writes and keeps one record of each
model call, tool call and sub-agent run, so that usage outlives the session it
came from.

## Requirements

### Requirement: Sources are configurable
The system SHALL read session logs from the Copilot directories the user
configures, each with a name and an optional start time. With no configuration it
SHALL read the Copilot CLI home.

#### Scenario: No configuration
- **WHEN** the user collects without a configuration file
- **THEN** the session logs in the Copilot CLI home are read, under the source name `cli`

#### Scenario: Usage before the start time
- **WHEN** a source has a start time and its logs hold calls made before it
- **THEN** those calls are not stored

#### Scenario: Missing directory
- **WHEN** a configured directory does not exist
- **THEN** the system names the source, collects the other sources and exits with a failure

#### Scenario: Source without session logs
- **WHEN** a configured directory holds no session log
- **THEN** the system names the source, collects the other sources and exits with a failure

#### Scenario: Invalid configuration
- **WHEN** the configuration file cannot be read as a valid configuration
- **THEN** the system says what is wrong, stores nothing and exits with a failure

### Requirement: Every model call is recorded
The system SHALL store a record for each model call in a log, including calls
made to compact the context. A record holds the time, source, session, agent,
kind, model, token counts, AI credits and duration.

#### Scenario: Ordinary call
- **WHEN** a log holds a model call
- **THEN** one record with its tokens and credits is stored

#### Scenario: Compaction
- **WHEN** a log holds a context compaction with token usage
- **THEN** one record of kind compaction is stored

#### Scenario: Compaction without usage
- **WHEN** a log holds a context compaction with no token usage
- **THEN** no record is stored and no error is reported

#### Scenario: Credits not reported
- **WHEN** a call has token counts and no AI credits
- **THEN** it is stored with its credits marked as unknown, not as zero

### Requirement: A call is stored once
The system SHALL store each call once, however often it is read and however many
logs hold it.

#### Scenario: Collecting again
- **WHEN** the user collects twice with no new usage in between
- **THEN** the second run adds no records

#### Scenario: Copied session
- **WHEN** two session logs hold the same call
- **THEN** one record is stored

#### Scenario: Session that grew
- **WHEN** a session gains calls after it was collected
- **THEN** the next run adds only the new calls

### Requirement: Stored records outlive their logs
The system SHALL keep a record after the session log it came from is deleted.

#### Scenario: Deleted session
- **WHEN** a collected session is deleted and the user collects again
- **THEN** its records are still stored

### Requirement: Unreadable input is reported
The system SHALL report a log it does not understand, naming the file and the
reason, and SHALL exit with a failure after collecting everything else. Such a
log SHALL be read again on the next run.

#### Scenario: Unknown format version
- **WHEN** a log does not start with a session start of a supported format version
- **THEN** nothing is stored from it and it is reported

#### Scenario: Damaged line
- **WHEN** a complete line of a log cannot be parsed, or a usage event lacks a required field
- **THEN** the other calls in the log are stored and the line is reported

#### Scenario: Line still being written
- **WHEN** the last line of a log is not yet complete
- **THEN** it is left for a later run without an error

### Requirement: Conversation content stays in the logs
The system MUST NOT store or print prompts, responses, tool arguments or results,
file contents, or other text from a log beyond the fields of a record.

#### Scenario: Stored data
- **WHEN** a log that holds conversation content is collected
- **THEN** the database holds none of it

#### Scenario: Error message
- **WHEN** a damaged line that holds conversation content is reported
- **THEN** the message gives the file, line number and reason, and no text from the line

### Requirement: Collection can repeat
The system SHALL be able to keep collecting at a set interval until it is
stopped. The packaged collector SHALL collect every minute.

#### Scenario: New usage
- **WHEN** usage is added while the collector is running
- **THEN** it is collected within about a minute, without the user doing anything

#### Scenario: A pass fails
- **WHEN** a pass cannot read a log or a source
- **THEN** the reason is in the collector's output and later passes still happen

#### Scenario: Stopped
- **WHEN** the collector is asked to stop
- **THEN** it stops promptly, with no log left partly saved

#### Scenario: Cannot start
- **WHEN** the collector cannot start repeating, for example because the configuration is invalid
- **THEN** it says why and waits for the interval before it exits, so that it is not restarted without a pause

#### Scenario: After a restart
- **WHEN** the machine has restarted and the user has enabled starting the containers
- **THEN** collection continues

### Requirement: The packaged collector is confined
The packaged collector SHALL have no network access, and of Copilot's data it
SHALL be able to reach only session logs, read-only.

#### Scenario: Reach of the running collector
- **WHEN** the packaged collector is running
- **THEN** it can open no network connection, cannot write to a source and cannot see sign-in data

### Requirement: Data survives the containers
Removing or recreating the containers MUST NOT lose stored records, nor settings
made in the dashboard application.

#### Scenario: Containers removed
- **WHEN** the containers are removed and started again
- **THEN** the records collected before are still there

#### Scenario: Containers and their volumes removed
- **WHEN** the containers are removed together with their volumes
- **THEN** the usage records are still there

#### Scenario: Dashboard settings
- **WHEN** the user changes something in Grafana and the containers are recreated
- **THEN** the change is still there

### Requirement: Collection does not change Copilot's data
The system MUST NOT create, change or delete anything in a source directory.

#### Scenario: After collecting
- **WHEN** a source directory is collected
- **THEN** its files are the same as before

### Requirement: Records survive an upgrade
The system SHALL bring a database made by an earlier version up to date by
itself, keeping every record.

#### Scenario: Database from the version before
- **WHEN** a newer version first opens a database that holds records
- **THEN** the same records, with the same monthly totals, are there afterwards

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
