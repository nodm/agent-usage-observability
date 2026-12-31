# Agent usage observability

Collects the usage data that AI coding agents and agent SDKs produce, shows it as
dashboards and metrics, and raises alerts. Everything runs on your own machine.

## Status

Design stage: there is no runnable code yet.

| Iteration | Scope | State |
|---|---|---|
| 1 | GitHub Copilot: CLI, VS Code Chat, apps built on the Copilot SDK; GitHub APIs where the account allows | Investigating data sources |
| Later | Claude Code, Claude Agent SDK, Codex, Antigravity and others | Not started |

## Documentation

- [Architecture](docs/architecture.md)
- [Architecture decision records](docs/adr/README.md)
- [Research: GitHub Copilot data sources](docs/research/copilot-data-sources.md)

Changes are planned with [OpenSpec](https://github.com/Fission-AI/OpenSpec) in
[`openspec/`](openspec/).

## Development

Requires Node.js and pnpm.

```bash
pnpm install
export OPENSPEC_TELEMETRY=0
pnpm exec openspec list
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The ADR, branch and commit skills in `.agents/skills/` come from
[github/awesome-copilot](https://github.com/github/awesome-copilot) and keep its
MIT notice.
