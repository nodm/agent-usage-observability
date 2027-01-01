## Why

The storage design depends on what GitHub Copilot exposes, and the earlier
prototype's notes were partly untested or out of date. Find out before building.

## What Changes

- Record, for the CLI, VS Code Chat and Copilot SDK apps, which usage data is
  available from telemetry, local files and GitHub APIs.
- Test whether the sources can be joined so that a model call is counted once.
- Feed the result into the architecture and ADR-0003.

The findings are in `docs/research/copilot-data-sources.md`. The spike changes no
system behaviour, so it has no spec deltas.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None.

## Impact

Documentation only. Probes read local data and accounts without changing them.
Live captures use AI credits.

## Out of scope

Other vendors' agents, and any product code.
