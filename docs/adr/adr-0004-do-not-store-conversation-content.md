---
title: "ADR-0004: Do not store conversation content"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["privacy", "storage", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0004: Do not store conversation content

## Status

**Accepted**

## Context

The goal is to collect all the usage data that agents provide. Copilot's local
files also hold what was said and done: prompts, responses, tool arguments and
results, and file contents. These can include source code and secrets. Usage
metrics do not need them.

## Decision

The project stores no prompts, responses, reasoning, tool arguments, tool results
or file contents. It stores usage metadata, such as tokens, credits, timings,
model, tool and skill names, repository and branch names, and error types.

An adapter may read a content field to derive such a value, and keeps only the
derived value. Content received over telemetry is dropped.

## Consequences

### Positive

- **POS-001**: The event store cannot leak code, prompts or secrets it does not hold.
- **POS-002**: Alerts and dashboards can be shared with less care.

### Negative

- **NEG-001**: A dashboard cannot show why a call was expensive or why it failed.
- **NEG-002**: A value that needs content cannot be derived later once Copilot has removed its files.

## Alternatives Considered

### Store all content

- **ALT-001**: **Description**: Keep everything the sources hold.
- **ALT-002**: **Rejection Reason**: Puts code and secrets in a second place for no metric that needs them.

### Content capture as an option

- **ALT-003**: **Description**: Off by default, with a setting to turn it on.
- **ALT-004**: **Rejection Reason**: Two code paths and protection for stored content, with no present need.

## Implementation Notes

- **IMP-001**: Adapters pick the fields they store. They never copy a whole record.
- **IMP-002**: Test each adapter with made-up content and check that none reaches the store.
- **IMP-003**: Error messages can quote content, so store the error type or code only.

## References

- **REF-001**: [ADR-0003](adr-0003-event-store-as-source-of-truth.md)
