## 1. Setup and the unproven assumptions

- [x] 1.1 Add TypeScript, the Node.js types, `tsconfig.json` with `erasableSyntaxOnly`, the Node.js 26 requirement and `test` and `typecheck` scripts; verify both scripts run
- [x] 1.2 Check that a rootless container with no network, a read-only root filesystem and no capabilities reads owner-only files from a read-only mount and writes a SQLite file owned by the host user, and that `podman-compose` adds the volumes of `compose.override.yaml`; record the result in ADR-0009 and stop for a decision if it fails
- [x] 1.3 Add the Grafana service and data source to `compose.yaml`; with made-up data, verify that Grafana on `127.0.0.1` queries a view from a read-only mount while another container writes, including an alert rule; record the plugin version and the result in ADR-0008 and stop for a decision if it fails

## 2. Store

- [x] 2.1 Implement the storage module with the schema, the `usage_call` view and saving a log's calls with its read state; verify with tests that saving twice adds nothing, unknown credits stay unknown and the database directory is readable by the owner only
- [x] 2.2 Add monthly totals to the module; verify with tests for two months, two sources, the UTC month boundary under another time zone and calls with unknown credits

## 3. Log adapter

- [x] 3.1 Read model calls and compactions from a source directory; verify with tests for each scenario of "Every model call is recorded" and "A call is stored once"
- [x] 3.2 Report unknown versions, damaged lines and missing fields, and leave an incomplete last line; verify with tests, including that no text from a log appears in output or in the database
- [x] 3.3 Skip unchanged logs; verify with tests that a grown log adds only new calls, a failed log is read again and nothing in the source directory changes

## 4. Commands

- [x] 4.1 Load the configuration with its defaults and start times; verify with tests for the source scenarios in the collection spec
- [x] 4.2 Add the `collect` (with `--full`) and `totals` commands with their exit codes; verify with tests that run them against temporary directories
- [x] 4.3 Add `collect --every`; verify with tests using a short interval that it repeats, continues after a failed pass and stops on `SIGTERM`
- [x] 4.4 Add the `Containerfile` and the collector service with its mounts, limits and restart policy; verify with temporary directories that usage added to a log is stored, `totals` runs in the container and the container has no network
- [x] 4.5 Give Grafana a named volume; verify that after `podman-compose down` and `up` the records and a change made in Grafana are still there, and that after `down -v` the records are
- [x] 4.6 Document setup, the configuration file, extra sources, the commands and starting after a reboot, and which commands remove data, in the README, and update its status and `docs/architecture.md`; verify the documented commands run as written
- [x] 4.7 Record in an ADR that the configured directories decide which account a record belongs to; verify it is in the ADR index and the open question is gone from the architecture

## 5. Check against real usage

- [x] 5.1 Ask the user, then add the local configuration and override for the tracked directories and start the containers; verify that two passes run and the second adds only new calls, noting the time each takes
- [x] 5.2 Ask the user, then enable `podman-restart.service`; verify the containers are running after the next restart
- [x] 5.3 Compare the current month's total with GitHub's figure for the tracked account and record the difference as a percentage, without account details, in the research document

## 6. Fixes from the review

- [x] 6.1 Wait for the interval before `collect --every` exits when it cannot start; verify with a test and a container that does not restart in a loop
- [x] 6.2 Report a source that holds no session log; verify with a test and a mistyped mount path
- [x] 6.3 Reject a start time on a day that does not exist; verify with a test
