# Agent usage observability

Collects the usage data that AI coding agents and agent SDKs produce, shows it as
dashboards and metrics, and raises alerts. Everything runs on your own machine.

## Status

The first collector works: it reads Copilot's session logs and stores one record
per model call, tool call and sub-agent run. It shows monthly totals, dashboards
of this month's AI credits, tools and sub-agents, and alerts against a monthly
budget. It can also fetch GitHub's own total.

| Iteration | Scope | State |
|---|---|---|
| 1 | GitHub Copilot: CLI, VS Code Chat, apps built on the Copilot SDK; GitHub APIs where the account allows | Collection, monthly totals, credits and tools dashboards, budget alerts and GitHub's monthly total |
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

- **collector** reads the session logs at once and then every minute. It has no
  network access and can only read them. Deleting a Copilot session removes its
  usage, so anything newer than the last pass is lost with it.
- **grafana** runs on <http://127.0.0.1:3300> with the usage database as its data
  source, two dashboards and two budget alerts. Sign in as `admin` with password `admin`, and
  set a new password when asked. Grafana answers only as `127.0.0.1` and redirects
  other host names there, `localhost` included.

If port 3300 is taken, set `GRAFANA_PORT` in a `.env` file in the repository,
which Git ignores, or in the environment, and recreate the containers:

```bash
echo GRAFANA_PORT=3400 >> .env
podman-compose down
podman-compose up -d
```

## Dashboard and alerts

The dashboards and alert rules are in the **Copilot** folder, and each dashboard
has a menu that leads to the others.

The dashboard is **Copilot AI credits**, in the **Copilot** folder, or at
<http://127.0.0.1:3300/d/copilot-credits>. It shows the current calendar month in
UTC: credits used against your budget, credits per day, model and source, and
calls and tokens per model. It also shows how many calls have unknown credits and
when the newest recorded call was made. `totals` still shows earlier months.

Set `monthlyCreditBudget` in the [configuration](#configuration) to compare usage
with a budget. Two alerts then fire when the month reaches 70% and 90% of it.

- Alerts are shown in Grafana only. Nothing is sent by email or chat, so look at
  the dashboard or at **Alerting** to see them.
- The session logs hold only the usage of the configured directories. Usage from
  other machines, on github.com or by other tools is missing, so
  [GitHub's figure](#githubs-figure) can be higher.
- Calls with unknown credits are not in any credit figure.
- If collection stops, the total stops rising and no alert follows. Check the time
  of the newest recorded call.

The dashboard and the alert rules are files in
[`grafana/provisioning/`](grafana/provisioning/). Change them there: Grafana does
not save changes to them.

## Tools and sub-agents

The dashboard **Copilot tools and sub-agents**, in the same folder or at
<http://127.0.0.1:3300/d/copilot-tools>, shows the current month in UTC:

- per source and tool, and per MCP server: calls, failed calls, denied or
  rejected calls and running time;
- per source and sub-agent: runs, failed runs, duration, tool calls and AI credits;
- the time spent waiting for permission, which running time leaves out.

Names of tools, MCP servers and sub-agents are stored, including ones you made up.
Arguments, results and error messages are not. A tool that asks you a question
counts the time until you answer as running.

## GitHub's figure

GitHub's own total of AI credits used this month can be fetched and shown beside
the total from the logs. When it was fetched in the last 10 minutes, the alerts,
the percentage used and the credits remaining count it instead of the local total.
It comes from an undocumented endpoint, which may change without notice, and is a
total only.

This needs, on the host: Node.js 26, systemd, and [`gh`](https://cli.github.com)
signed in to the account that Copilot is billed to (`gh auth login --hostname
<host>`). It runs outside the containers, so that your token stays with `gh`.

1. Rebuild the containers, so that the collector knows the setting (see
   [Other sources](#other-sources)).
2. Add `github` to the [configuration](#configuration), with the host and your
   login there. If `gh` is switched to another account on that host, the figure
   is rejected.
3. From the repository, try one fetch, then install the service:

```bash
node src/cli.ts quota

mkdir -p ~/.config/systemd/user
sed -e "s|@NODE@|$(command -v node)|" -e "s|@REPO@|$PWD|" \
  systemd/agent-usage-github.service > ~/.config/systemd/user/agent-usage-github.service
systemctl --user daemon-reload
systemctl --user enable --now agent-usage-github.service
```

It fetches every minute and writes failures to the journal:

```bash
journalctl --user -u agent-usage-github.service -n 5
```

The service does not see your shell's `PATH`, so `gh` has to be in a system
directory such as `/usr/bin`. It runs the code in your checkout with the Node.js found when you
installed it: install it again after moving either. It sees no settings of your
shell, so a custom `XDG_CONFIG_HOME` or `XDG_DATA_HOME` has to be added to the
unit as `Environment=`. To run it without a login session, enable lingering as in
[Starting after a reboot](#starting-after-a-reboot).

To remove it:

```bash
systemctl --user disable --now agent-usage-github.service
rm ~/.config/systemd/user/agent-usage-github.service
systemctl --user daemon-reload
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
`cli` and there is no budget.

List the Copilot directories of the one account whose usage you want to count.
Nothing in a log says which account was billed, so every session in a listed
directory is counted
([ADR-0010](docs/adr/adr-0010-assign-records-to-an-account-by-source-directory.md)).

```json
{
  "monthlyCreditBudget": 1000,
  "github": { "host": "example.ghe.com", "login": "made-up-user" },
  "sources": [
    { "name": "cli", "directory": "~/.copilot" },
    { "name": "app", "directory": "/sources/app", "startTime": "2030-01-31T09:00:00Z" }
  ]
}
```

| Setting | Meaning |
|---|---|
| `monthlyCreditBudget` | Optional. AI credits per calendar month in UTC, above zero, that the dashboard and alerts compare usage with. It is your own figure, not read from GitHub. |
| `github` | Optional. The GitHub `host` and your `login` there, to [fetch GitHub's own figure](#githubs-figure). Without it, nothing is asked of GitHub. |
| `name` | Shown in the totals. Each source needs its own. Records keep the name they were stored under, so renaming a source splits its totals. |
| `directory` | A Copilot directory, the one that holds `session-state`, as the collector sees it: the path inside the container. |
| `startTime` | Optional. Earlier calls are ignored, for a directory that changed account. Set it before the directory is first collected: stored records stay. |

A list replaces the default, so keep the `cli` entry in it.

The collector reads the file when it starts, so restart it after a change:

```bash
podman-compose restart collector
```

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

After changing the code, or after getting a newer version, rebuild and recreate
the containers. Without `down`, the image is rebuilt and the old containers keep
running. A newer version may upgrade the database when the collector starts, so
[back it up](#your-data) first.

```bash
podman-compose down
podman-compose up -d --build
```

## Upgrading

Stop everything that uses the database, back it up, and only then update the
checkout. The two `systemctl` lines are for the
[GitHub figure service](#githubs-figure), if you installed it: it runs the code in
your checkout and would upgrade the database as soon as that changes.

```bash
podman-compose down
systemctl --user stop agent-usage-github.service
cp ~/.local/share/agent-usage-observability/usage.db ~/usage-backup.db
git pull
podman-compose up -d --build
systemctl --user start agent-usage-github.service
```

- `down` keeps all data (see [Your data](#your-data), also for the database path
  under `$XDG_DATA_HOME`).
- Do not pull while Grafana runs. It reads new dashboard files at once, and may
  then leave them in their old folder.
- `podman-compose up -d --build` alone can leave the old collector running.

The first pass after an upgrade that adds new records reads every log again, so it
takes longer.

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
under `$XDG_DATA_HOME`. It holds token counts, credits, models, session IDs,
names of tools, MCP servers and sub-agents, their times and outcomes, and GitHub's
latest figure, and no prompts, responses, tool arguments or results, or file
contents. It can be the only copy of usage from deleted sessions, so back it up. Stop the collector while you copy it:

```bash
podman-compose stop collector
cp ~/.local/share/agent-usage-observability/usage.db ~/usage-backup.db
podman-compose start collector
```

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

Every pull request runs the tests, the type check, `openspec validate --all` and
a build of the collector image
([ADR-0013](docs/adr/adr-0013-run-checks-with-github-actions.md)).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The ADR, branch and commit skills in `.agents/skills/` come from
[github/awesome-copilot](https://github.com/github/awesome-copilot) and keep its
MIT notice.
