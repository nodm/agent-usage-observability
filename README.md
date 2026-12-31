# Agent usage observability

Collects the usage data that AI coding agents and agent SDKs produce, shows it as
dashboards and metrics, and raises alerts. Everything runs on your own machine.

## Status

The first collector works: it reads Copilot's session logs, stores one record per
model call and shows monthly totals. There are no dashboards or alerts yet.

| Iteration | Scope | State |
|---|---|---|
| 1 | GitHub Copilot: CLI, VS Code Chat, apps built on the Copilot SDK; GitHub APIs where the account allows | Collection and monthly totals |
| Later | Claude Code, Claude Agent SDK, Codex, Antigravity and others | Not started |

## Setup

Needs Linux with rootless [Podman](https://podman.io) and
[`podman-compose`](https://github.com/containers/podman-compose) (checked with
5.7.0 and 1.5.0), and the Copilot CLI's session logs in `~/.copilot`. The first
start downloads the images and Grafana's SQLite plugin.

From the repository:

```bash
podman-compose up -d --build
podman-compose logs collector
```

This starts two containers:

- **collector** reads the session logs at once and then every 5 minutes. It has no
  network access and can only read them. Deleting a Copilot session removes its
  usage, so anything newer than the last pass is lost with it.
- **grafana** runs on <http://127.0.0.1:3300> with the usage database as its data
  source, and no dashboards yet. Sign in as `admin` with password `admin`, and
  set a new password when asked. Grafana answers only as `127.0.0.1` and redirects
  other host names there, `localhost` included.

If port 3300 is taken, set `GRAFANA_PORT` in a `.env` file in the repository,
which Git ignores, or in the environment, and recreate the containers:

```bash
echo GRAFANA_PORT=3400 >> .env
podman-compose down
podman-compose up -d
```

## Commands

```bash
# Calls, tokens and AI credits per month, in UTC
podman-compose exec collector node src/cli.ts totals

# One pass now; --full also reads the logs that have not changed
podman-compose exec collector node src/cli.ts collect
podman-compose exec collector node src/cli.ts collect --full
```

`collect` exits with a failure when a source or a log cannot be read, and names
it. The collector prints the same messages and tries again at the next pass.

A source with no session logs is reported too, because a mistyped path in a mount
gives an empty folder. A new CLI installation is reported until its first session.

## Configuration

The file is optional: `~/.config/agent-usage-observability/config.json`, or under
`$XDG_CONFIG_HOME`. Without it, the Copilot CLI home is collected under the name
`cli`.

List the Copilot directories of the one account whose usage you want to count.
Nothing in a log says which account was billed, so every session in a listed
directory is counted
([ADR-0010](docs/adr/adr-0010-assign-records-to-an-account-by-source-directory.md)).

```json
{
  "sources": [
    { "name": "cli", "directory": "~/.copilot" },
    { "name": "app", "directory": "/sources/app", "startTime": "2030-01-31T09:00:00Z" }
  ]
}
```

| Setting | Meaning |
|---|---|
| `name` | Shown in the totals. Each source needs its own. Records keep the name they were stored under, so renaming a source splits its totals. |
| `directory` | A Copilot directory, the one that holds `session-state`, as the collector sees it: the path inside the container. |
| `startTime` | Optional. Earlier calls are ignored, for a directory that changed account. Set it before the directory is first collected: stored records stay. |

A list replaces the default, so keep the `cli` entry in it.

### Other sources

Only the CLI home is mounted by `compose.yaml`. Mount the `session-state` folder
of any other directory in `compose.override.yaml`, which Git ignores:

```yaml
services:
  collector:
    volumes:
      - ~/made-up-app/copilot/session-state:/sources/app/session-state:ro
```

The configuration above then names it as `/sources/app`. After changing either
file, recreate the containers:

```bash
podman-compose down
podman-compose up -d
```

After changing the code, add `--build` to the `up` command.

## Starting after a reboot

The containers restart with the machine once lingering and Podman's restart
service are on for your user. The service starts every container of yours that
has the restart policy `always`, not only these two.

```bash
loginctl enable-linger "$USER"
systemctl --user enable podman-restart.service
```

Under WSL the containers start when the distribution next starts, not when
Windows does.

## Your data

The usage database is `~/.local/share/agent-usage-observability/usage.db`, or
under `$XDG_DATA_HOME`. It holds token counts, credits, models and session IDs,
and no prompts, responses or file contents. It can be the only copy of usage from
deleted sessions, so back it up.

| Command | Removes |
|---|---|
| `podman-compose down` | The containers. All data stays. |
| `podman-compose down -v` | Also what was made in Grafana's UI, including its password. Usage records stay. |
| Deleting the database directory | The usage records, for good. |

## Documentation

- [Architecture](docs/architecture.md)
- [Architecture decision records](docs/adr/README.md)
- [Research: GitHub Copilot data sources](docs/research/copilot-data-sources.md)

Changes are planned with [OpenSpec](https://github.com/Fission-AI/OpenSpec) in
[`openspec/`](openspec/).

## Development

Requires Node.js 26 or newer and pnpm. Node.js runs the TypeScript sources
directly, so there is nothing to build.

```bash
pnpm install
pnpm test
pnpm typecheck
export OPENSPEC_TELEMETRY=0
pnpm exec openspec list
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The ADR, branch and commit skills in `.agents/skills/` come from
[github/awesome-copilot](https://github.com/github/awesome-copilot) and keep its
MIT notice.
