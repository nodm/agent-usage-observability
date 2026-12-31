---
title: "ADR-0002: Start with GitHub Copilot for one local developer"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["scope", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0002: Start with GitHub Copilot for one local developer

## Status

**Accepted**

## Context

The goal is to cover many coding agents and agent SDKs. Each exposes different
data, and the needs of one developer differ from those of a team.

## Decision

Iteration 1 covers GitHub Copilot only: CLI, VS Code Chat, apps built on the
Copilot SDK, and GitHub APIs where the account allows. It serves one developer,
runs on that developer's machine and has no authentication.

## Consequences

### Positive

- **POS-001**: One vendor's data model is learned well before it is generalised.
- **POS-002**: No accounts, access control or central hosting to build.

### Negative

- **NEG-001**: The data model may need changes when a second vendor is added.
- **NEG-002**: Team use later means adding users, machines and access control to stored data.

## Alternatives Considered

### All agents from the start

- **ALT-001**: **Description**: Ingest Copilot, Claude Code, Codex and Antigravity in iteration 1.
- **ALT-002**: **Rejection Reason**: Too many unknown formats at once to finish a first version.

### Team server from the start

- **ALT-003**: **Description**: Central deployment with several users.
- **ALT-004**: **Rejection Reason**: No team needs it yet, and it adds authentication and privacy work.

## Implementation Notes

- **IMP-001**: Keep vendor-specific parsing in source adapters so later agents do not change storage or dashboards.

## References

- **REF-001**: [Architecture](../architecture.md)
