## 1. Read-only investigation

- [x] 1.1 Inventory the CLI database and session logs (names and counts only)
- [x] 1.2 List span attributes and metrics received from the CLI, SDK apps and VS Code Chat
- [x] 1.3 Inventory VS Code chat session files
- [x] 1.4 Test joining spans, logs and database
- [x] 1.5 Read the documentation for GitHub APIs, VS Code and SDK telemetry and hooks
- [x] 1.6 Probe the GitHub APIs for the account `gh` is signed in to
- [x] 1.7 Write the findings

## 2. Needs the maintainer

- [ ] 2.1 Grant `gh` the `user` scope and check what the billing endpoints return
- [ ] 2.2 Sign `gh` in to the account the CLI uses and try the quota endpoint
- [ ] 2.3 Chat once in VS Code with each harness in use, then check which files and signals record it

## 3. Controlled captures (use AI credits)

- [ ] 3.1 Run one CLI prompt with the file exporter and compare it with the database and logs
- [ ] 3.2 Check whether the CLI exports to a plain `http://` endpoint
- [ ] 3.3 Check whether an SDK app can report under its own service name

## 4. Conclude

- [ ] 4.1 Find how long Copilot keeps session files and database rows
- [ ] 4.2 Update the findings and check that ADR-0003 still holds
