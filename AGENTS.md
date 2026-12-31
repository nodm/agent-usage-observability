# Agent instructions

Collects the usage data that AI coding agents produce, shows it as dashboards and
metrics, and raises alerts. The first iteration covers GitHub Copilot only.

## Read first

- [README.md](README.md): status
- [docs/architecture.md](docs/architecture.md): the design and its open questions
- [docs/adr/](docs/adr/README.md): decisions and why they were made
- `openspec/specs/`: how the system behaves today
- `openspec/changes/`: planned changes. A change's `tasks.md` shows the next task.

## Rules

- This repository is public. Commit no real usage data, account names, host names,
  organisation or project names, repository names, or paths from a developer's
  machine. Test fixtures are made up, not copied from real sessions.
- Local Copilot data holds prompts, responses, tool arguments and file contents.
  Read only the fields you need, open databases read-only, and never print or
  store content ([ADR-0004](docs/adr/adr-0004-do-not-store-conversation-content.md)).
- Do not change the user's Copilot, VS Code or shell configuration without asking.
- A new or changed decision gets an ADR, using the
  `create-architectural-decision-record` skill. Keep `docs/architecture.md`
  describing the design as it is now.
- Behaviour changes go through OpenSpec: propose, review, apply, archive.
- Install with `pnpm`, never globally, and keep its release-age protection.

## Git

Follow [CONTRIBUTING.md](CONTRIBUTING.md): Conventional Branches and Conventional
Commits, using the `conventional-branch` and `conventional-commit` skills.

- Commit and push only when the user asks. This overrides the
  `conventional-commit` skill, which says to commit without confirmation.
- Use a purpose prefix (`feat/`, `fix/`, `hotfix/`, `release/`, `chore/`), not an
  agent prefix.

## OpenSpec

```bash
export OPENSPEC_TELEMETRY=0
pnpm exec openspec list
pnpm exec openspec validate --all
```

The workflows are described in `.agents/skills/openspec*/SKILL.md`.
