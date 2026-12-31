## ADDED Requirements

### Requirement: Records survive an upgrade
The system SHALL bring a database made by an earlier version up to date by
itself, keeping every record.

#### Scenario: Database from the version before
- **WHEN** a newer version first opens a database that holds records
- **THEN** the same records, with the same monthly totals, are there afterwards
