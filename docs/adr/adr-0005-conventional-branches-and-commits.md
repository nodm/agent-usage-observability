---
title: "ADR-0005: Use Conventional Branches and Conventional Commits"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["process", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0005: Use Conventional Branches and Conventional Commits

## Status

**Accepted**

## Context

People and several coding agents will create branches and commits in a public
repository. Without a shared form, history is hard to scan and cannot be used to
build a changelog or choose a version number.

## Decision

Branch names follow Conventional Branch and commit messages follow Conventional
Commits. [CONTRIBUTING.md](../../CONTRIBUTING.md) lists the types used here.
Branches are named for their purpose, not for the agent that made them.

## Consequences

### Positive

- **POS-001**: History and branch lists show what each change is for.
- **POS-002**: Changelogs and versions can be generated later.

### Negative

- **NEG-001**: Contributors have to learn the types.
- **NEG-002**: Nothing enforces the form until a hook or CI check is added.

## Alternatives Considered

### No convention

- **ALT-001**: **Description**: Free-form names and messages.
- **ALT-002**: **Rejection Reason**: Varies with every person and agent.

### Agent branch prefixes

- **ALT-003**: **Description**: Name branches `claude/`, `copilot/` and so on.
- **ALT-004**: **Rejection Reason**: Says who wrote the change instead of what it is for.

## Implementation Notes

- **IMP-001**: The `conventional-branch` and `conventional-commit` skills in `.agents/skills/` come from github/awesome-copilot unchanged. `AGENTS.md` takes precedence over them.

## References

- **REF-001**: https://conventionalbranch.org
- **REF-002**: https://www.conventionalcommits.org/en/v1.0.0/
