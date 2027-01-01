## 1. Read-only investigation

- [x] 1.1 Inventory the CLI database and session logs (names and counts only)
- [x] 1.2 List span attributes and metrics received from the CLI, SDK apps and VS Code Chat
- [x] 1.3 Inventory VS Code chat session files
- [x] 1.4 Test joining spans, logs and database
- [x] 1.5 Read the documentation for GitHub APIs, VS Code and SDK telemetry and hooks
- [x] 1.6 Probe the GitHub APIs for the account `gh` is signed in to
- [x] 1.7 Write the findings

## 2. Needs the maintainer

- [x] 2.1 Get the quota of the account the CLI uses (the SDK does it, without a `gh` login)
- [x] 2.2 Chat once in VS Code, then check which files and signals record it (agent host; the deprecated older harness was not tested)
- [x] 2.3 Sign `gh` in to the account the CLI uses and check whether the quota endpoint returns the credits used

## 3. Controlled captures (use AI credits)

- [ ] 3.1 Run one CLI prompt with the file exporter and compare it with the database and logs. Not run: nothing built depends on it, and the answer may change before telemetry is added
- [x] 3.2 Check whether the CLI exports to a plain `http://` endpoint. It does (CLI 1.0.129, local stand-in model)
- [x] 3.3 Check whether an SDK app can report under its own service name. It can, with `OTEL_SERVICE_NAME`: tried with the CLI, and the SDK passes the environment on; not tried through an app

## 4. Conclude

- [x] 4.1 Find how long Copilot keeps session files and database rows
- [x] 4.2 Update the findings and check that ADR-0003 still holds. It holds
