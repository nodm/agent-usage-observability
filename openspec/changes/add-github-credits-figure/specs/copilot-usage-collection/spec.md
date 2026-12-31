## MODIFIED Requirements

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
