---
title: "ADR-0001: Plan changes with OpenSpec and record decisions as ADRs"
status: "Accepted"
date: "2026-12-31"
authors: "Project maintainer"
tags: ["process", "decision"]
supersedes: ""
superseded_by: ""
---

# ADR-0001: Plan changes with OpenSpec and record decisions as ADRs

## Status

**Accepted**

## Context

The project is built largely with coding agents. They need to know how the system
is meant to behave, what is planned next and why earlier choices were made,
without relying on a past conversation.

## Decision

Behaviour changes are planned and specified with OpenSpec in `openspec/`.
Lasting decisions are recorded as ADRs in `docs/adr/`, following the
`create-architectural-decision-record` skill. `docs/architecture.md` describes the
design as it is now.

## Consequences

### Positive

- **POS-001**: A change is reviewed as a proposal before code is written.
- **POS-002**: Specs and decisions travel with the code and are readable by any agent.

### Negative

- **NEG-001**: Each change carries planning documents.
- **NEG-002**: OpenSpec adds a Node.js development dependency whatever language the product uses.

## Alternatives Considered

### Issues and pull request descriptions only

- **ALT-001**: **Description**: Track intent in GitHub issues and pull requests.
- **ALT-002**: **Rejection Reason**: Current behaviour is spread over history instead of written down in one place.

### A single design document

- **ALT-003**: **Description**: Keep requirements and decisions in one file.
- **ALT-004**: **Rejection Reason**: It grows without bound and loses the reasons behind replaced choices.

## Implementation Notes

- **IMP-001**: OpenSpec is pinned in `package.json` and runs with `pnpm exec openspec`.
- **IMP-002**: A change that reverses a decision needs a new ADR that supersedes the old one.

## References

- **REF-001**: https://github.com/Fission-AI/OpenSpec
- **REF-002**: https://github.com/github/awesome-copilot/blob/main/skills/create-architectural-decision-record/SKILL.md
