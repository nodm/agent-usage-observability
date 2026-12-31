# Contributing

## Branches

Branches follow [Conventional Branch](https://conventionalbranch.org):
`<type>/<description>`, in lowercase kebab-case, created from `main`.

| Type | For |
|---|---|
| `feat/` | New behaviour |
| `fix/` | Bug fixes |
| `hotfix/` | Urgent fixes to a release |
| `release/` | Release preparation, such as `release/v1.2.0` |
| `chore/` | Documentation, dependencies and configuration |

Name the branch for its purpose, whoever writes the code. Agent prefixes such as
`claude/` or `copilot/` are not used. A branch for an OpenSpec change takes the
change's name, such as `feat/add-copilot-cli-adapter`.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org):
`<type>(<optional scope>): <description>`, with the description in the imperative.
Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`,
`chore`, `revert`. Mark a breaking change with `!` and a `BREAKING CHANGE:` footer.

## Changes

- Plan behaviour changes with [OpenSpec](openspec/) before writing code.
- Record decisions in [`docs/adr/`](docs/adr/README.md).
- Never commit real usage data or anything that identifies an account or
  organisation.
