---
title: "ADR-0007: Write the application in TypeScript"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["architecture", "language", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0007: Write the application in TypeScript

## Status

**Accepted**

## Context

The architecture left the implementation language open, with TypeScript and Python
as candidates. The project already uses pnpm for its tooling.

## Decision

Write the application in TypeScript, the maintainer's preference, and run it on
Node.js 26 or newer.

Node.js runs the TypeScript sources directly, so there is no build step. The
compiler is used for type checking only, and tests use the built-in test runner.

## Consequences

### Positive

- **POS-001**: One language and package manager for the application and its tooling.
- **POS-002**: No build output, and few dependencies.

### Negative

- **NEG-001**: Only TypeScript syntax that can be erased is usable, so no enums or parameter properties.
- **NEG-002**: Needs a recent Node.js version.

## Alternatives Considered

### Python

- **ALT-001**: **Description**: Python with its built-in SQLite module.
- **ALT-002**: **Rejection Reason**: The maintainer prefers TypeScript.

## Implementation Notes

- **IMP-001**: Turn on `erasableSyntaxOnly` so the type check rejects syntax Node.js cannot run.
- **IMP-002**: Keep runtime dependencies to what the standard library cannot do.

## References

- **REF-001**: [ADR-0008](adr-0008-store-records-in-sqlite.md)
- **REF-002**: https://nodejs.org/api/typescript.html
