// The only code that knows SQL. See docs/adr/adr-0008-store-records-in-sqlite.md.
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type ModelCall = {
  /** Identifies the call: a call saved under a known ID is not saved again. */
  id: string;
  requestId: string | null;
  /** Seconds since 1970, UTC. */
  time: number;
  source: string;
  session: string;
  agent: string | null;
  kind: "call" | "compaction";
  model: string;
  /** Includes cache reads and writes. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number | null;
  durationMs: number;
  /** AI credits in billionths, or null when not reported. */
  nanoAiu: number | null;
};

export type ToolCall = {
  /** The tool call ID: one record per call. */
  id: string;
  source: string;
  session: string;
  /** The sub-agent that made the call, or null for the session's own agent. */
  agent: string | null;
  /** Start and end in milliseconds since 1970, UTC; no end while it runs. */
  startedMs: number;
  endedMs: number | null;
  tool: string;
  mcpServer: string | null;
  outcome: "ok" | "failed" | "denied" | "rejected" | null;
  /** Time within the call spent waiting for permission. */
  waitMs: number;
};

export type SubagentRun = {
  /** The ID of the tool call that started the run. */
  id: string;
  source: string;
  session: string;
  /** The agent that ran; its model calls and tool calls carry the same. */
  agent: string;
  startedMs: number;
  endedMs: number | null;
  name: string;
  model: string | null;
  outcome: "ok" | "failed" | "cancelled" | null;
  durationMs: number | null;
};

/** What a log holds besides model calls. */
export type Activity = { tools: ToolCall[]; subagents: SubagentRun[] };

/** What a log looked like when it was last read completely. */
export type LogState = {
  size: number;
  modifiedMs: number;
  startTime: number | null;
};

export type MonthlyTotals = {
  month: string;
  source: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Sum over the calls with known credits, or null when there are none. */
  credits: number | null;
  callsWithUnknownCredits: number;
};

/** GitHub's total of AI credits used in the period that ends at `resetsAt`. */
export type GithubUsage = {
  fetchedAt: number;
  creditsUsed: number;
  resetsAt: number;
};

/** The current UTC month against the budget. */
export type BudgetStatus = {
  /** Sum over the calls with known credits. */
  usedCredits: number;
  /** GitHub's figure for this month, or null when none was fetched. */
  githubCredits: number | null;
  /** When the figure was last fetched, in any month. */
  githubFetchedAt: number | null;
  /** Whether that figure is recent enough to count. */
  githubCurrent: boolean;
  /** What is compared with the budget: GitHub's figure when current, else the sum. */
  countedCredits: number;
  /** The next three are null when no budget is set. */
  budgetCredits: number | null;
  remainingCredits: number | null;
  percentUsed: number | null;
  callsWithUnknownCredits: number;
  /** Of any month, or null when there are no records. */
  newestCallTime: number | null;
};

export type Store = {
  /**
   * Saves what one log holds and its read state, all or nothing, and returns how
   * many model calls were new. Without a state the log is read again next time.
   * A stored tool call or run changes only when it is saved with a later end.
   */
  saveLog(path: string, calls: ModelCall[], state: LogState | undefined, activity?: Activity): Promise<number>;
  logState(path: string): Promise<LogState | undefined>;
  monthlyTotals(): Promise<MonthlyTotals[]>;
  /** Keeps GitHub's figure in place of the earlier one. */
  saveGithubUsage(usage: GithubUsage): Promise<void>;
  /** Sets the monthly budget in AI credits; null removes it. */
  saveBudget(monthlyCredits: number | null): Promise<void>;
  budgetStatus(): Promise<BudgetStatus>;
  close(): Promise<void>;
};

// Step n takes a database from version n to n + 1. Released steps do not change:
// add another one. Dashboards and alerts read the views.
// Exported so that tests can build an older database.
export const upgrades = [
  `
  CREATE TABLE IF NOT EXISTS model_call (
    id TEXT PRIMARY KEY,
    request_id TEXT,
    time BIGINT NOT NULL,
    source TEXT NOT NULL,
    session TEXT NOT NULL,
    agent TEXT,
    kind TEXT NOT NULL,
    model TEXT NOT NULL,
    input_tokens BIGINT NOT NULL,
    output_tokens BIGINT NOT NULL,
    cache_read_tokens BIGINT NOT NULL,
    cache_write_tokens BIGINT NOT NULL,
    reasoning_tokens BIGINT,
    duration_ms BIGINT NOT NULL,
    nano_aiu BIGINT
  );
  CREATE TABLE IF NOT EXISTS log_file (
    path TEXT PRIMARY KEY,
    size BIGINT NOT NULL,
    modified_ms BIGINT NOT NULL,
    start_time BIGINT
  );
  CREATE VIEW IF NOT EXISTS usage_call AS
    SELECT *,
      strftime('%Y-%m', time, 'unixepoch') AS month,
      nano_aiu / 1e9 AS credits
    FROM model_call;
  `,
  `
  CREATE TABLE budget (monthly_credits DOUBLE PRECISION NOT NULL);
  DROP VIEW usage_call;
  CREATE VIEW usage_call AS
    SELECT *,
      strftime('%Y-%m', time, 'unixepoch') AS month,
      strftime('%Y-%m-%d', time, 'unixepoch') AS day,
      nano_aiu / 1e9 AS credits
    FROM model_call;
  CREATE VIEW current_month_call AS
    SELECT * FROM usage_call WHERE month = strftime('%Y-%m', 'now');
  CREATE VIEW budget_status AS
    SELECT *,
      budget_credits - used_credits AS remaining_credits,
      used_credits * 100 / budget_credits AS percent_used
    FROM (
      SELECT
        (SELECT coalesce(sum(nano_aiu), 0) / 1e9 FROM current_month_call) AS used_credits,
        (SELECT monthly_credits FROM budget) AS budget_credits,
        (SELECT count(*) - count(nano_aiu) FROM current_month_call) AS calls_with_unknown_credits,
        (SELECT max(time) FROM model_call) AS newest_call_time
    ) AS totals;
  `,
  `
  CREATE TABLE github_usage (
    fetched_at BIGINT NOT NULL,
    credits_used DOUBLE PRECISION NOT NULL,
    resets_at BIGINT NOT NULL
  );
  DROP VIEW budget_status;
  -- GitHub's figure counts when fetched in the last 10 minutes, in this UTC
  -- month, for a period that has not ended.
  CREATE VIEW budget_status AS
    SELECT *,
      budget_credits - counted_credits AS remaining_credits,
      counted_credits * 100 / budget_credits AS percent_used
    FROM (
      SELECT *,
        CASE WHEN github_current = 1 THEN github_credits ELSE used_credits END AS counted_credits
      FROM (
        SELECT *,
          CASE WHEN github_credits IS NOT NULL AND github_fetched_at >= unixepoch() - 600
            THEN 1 ELSE 0 END AS github_current
        FROM (
          SELECT
            (SELECT coalesce(sum(nano_aiu), 0) / 1e9 FROM current_month_call) AS used_credits,
            (SELECT monthly_credits FROM budget) AS budget_credits,
            (SELECT count(*) - count(nano_aiu) FROM current_month_call) AS calls_with_unknown_credits,
            (SELECT max(time) FROM model_call) AS newest_call_time,
            (SELECT credits_used FROM github_usage
              WHERE strftime('%Y-%m', fetched_at, 'unixepoch') = strftime('%Y-%m', 'now')
                AND resets_at > unixepoch()) AS github_credits,
            (SELECT fetched_at FROM github_usage) AS github_fetched_at
        ) AS figures
      ) AS checked
    ) AS totals;
  `,
  `
  CREATE TABLE tool_call (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    session TEXT NOT NULL,
    agent TEXT,
    time BIGINT NOT NULL,
    ended_ms BIGINT,
    tool TEXT NOT NULL,
    mcp_server TEXT,
    outcome TEXT,
    duration_ms BIGINT,
    wait_ms BIGINT NOT NULL
  );
  CREATE TABLE subagent_run (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    session TEXT NOT NULL,
    agent TEXT NOT NULL,
    time BIGINT NOT NULL,
    ended_ms BIGINT,
    name TEXT NOT NULL,
    model TEXT,
    outcome TEXT,
    duration_ms BIGINT
  );
  CREATE INDEX tool_call_agent ON tool_call (session, agent);
  CREATE INDEX model_call_agent ON model_call (session, agent);
  CREATE VIEW current_month_tool_call AS
    SELECT *, max(duration_ms - wait_ms, 0) AS running_ms
    FROM tool_call
    WHERE strftime('%Y-%m', time, 'unixepoch') = strftime('%Y-%m', 'now');
  -- A run's tool calls and model calls are those of its agent in its session.
  CREATE VIEW current_month_subagent_run AS
    SELECT r.*,
      (SELECT count(*) FROM tool_call AS t WHERE t.session = r.session AND t.agent = r.agent) AS tool_calls,
      (SELECT sum(nano_aiu) / 1e9 FROM model_call AS m
        WHERE m.session = r.session AND m.agent = r.agent) AS credits,
      (SELECT count(*) - count(nano_aiu) FROM model_call AS m
        WHERE m.session = r.session AND m.agent = r.agent) AS calls_with_unknown_credits
    FROM subagent_run AS r
    WHERE strftime('%Y-%m', r.time, 'unixepoch') = strftime('%Y-%m', 'now');
  -- The read state starts again, so that every log is read for these. It is a new
  -- table because an earlier version that is still running keeps writing
  -- log_file, which would mark logs as read.
  CREATE TABLE log_read (
    path TEXT PRIMARY KEY,
    size BIGINT NOT NULL,
    modified_ms BIGINT NOT NULL,
    start_time BIGINT
  );
  `,
];

export async function openStore(directory: string): Promise<Store> {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  const db = new DatabaseSync(join(directory, "usage.db"));
  // Grafana reads the same file, so wait for it instead of failing.
  db.exec("PRAGMA busy_timeout = 5000");

  const transaction = <T>(work: () => T): T => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  // Read inside the transaction, so that two processes do not both upgrade.
  transaction(() => {
    const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
    // A database from a later version is left as it is.
    if (version >= upgrades.length) return;
    for (const step of upgrades.slice(version)) db.exec(step);
    db.exec(`PRAGMA user_version = ${upgrades.length}`);
  });

  const insertCall = db.prepare(`
    INSERT INTO model_call (
      id, request_id, time, source, session, agent, kind, model, input_tokens,
      output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens,
      duration_ms, nano_aiu
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING
  `);
  const saveTool = db.prepare(`
    INSERT INTO tool_call (
      id, source, session, agent, time, ended_ms, tool, mcp_server, outcome,
      duration_ms, wait_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      ended_ms = excluded.ended_ms,
      outcome = excluded.outcome,
      duration_ms = excluded.duration_ms,
      wait_ms = excluded.wait_ms
    WHERE excluded.ended_ms IS NOT NULL
      AND (tool_call.ended_ms IS NULL OR excluded.ended_ms > tool_call.ended_ms)
  `);
  const saveRun = db.prepare(`
    INSERT INTO subagent_run (
      id, source, session, agent, time, ended_ms, name, model, outcome, duration_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      ended_ms = excluded.ended_ms,
      model = excluded.model,
      outcome = excluded.outcome,
      duration_ms = excluded.duration_ms
    WHERE excluded.ended_ms IS NOT NULL
      AND (subagent_run.ended_ms IS NULL OR excluded.ended_ms > subagent_run.ended_ms)
  `);
  const saveState = db.prepare(`
    INSERT INTO log_read (path, size, modified_ms, start_time) VALUES (?, ?, ?, ?)
    ON CONFLICT (path) DO UPDATE SET
      size = excluded.size,
      modified_ms = excluded.modified_ms,
      start_time = excluded.start_time
  `);
  const deleteState = db.prepare("DELETE FROM log_read WHERE path = ?");
  const readState = db.prepare(
    `SELECT size, modified_ms AS "modifiedMs", start_time AS "startTime"
     FROM log_read WHERE path = ?`,
  );
  const readTotals = db.prepare(`
    SELECT month, source,
      count(*) AS calls,
      sum(input_tokens) AS "inputTokens",
      sum(output_tokens) AS "outputTokens",
      sum(cache_read_tokens) AS "cacheReadTokens",
      sum(cache_write_tokens) AS "cacheWriteTokens",
      sum(nano_aiu) / 1e9 AS credits,
      count(*) - count(nano_aiu) AS "callsWithUnknownCredits"
    FROM usage_call
    GROUP BY month, source
    ORDER BY month, source
  `);

  const deleteBudget = db.prepare("DELETE FROM budget");
  const insertBudget = db.prepare("INSERT INTO budget (monthly_credits) VALUES (?)");
  const deleteGithubUsage = db.prepare("DELETE FROM github_usage");
  const insertGithubUsage = db.prepare(
    "INSERT INTO github_usage (fetched_at, credits_used, resets_at) VALUES (?, ?, ?)",
  );
  const readBudgetStatus = db.prepare(`
    SELECT used_credits AS "usedCredits",
      github_credits AS "githubCredits",
      github_fetched_at AS "githubFetchedAt",
      github_current AS "githubCurrent",
      counted_credits AS "countedCredits",
      budget_credits AS "budgetCredits",
      remaining_credits AS "remainingCredits",
      percent_used AS "percentUsed",
      calls_with_unknown_credits AS "callsWithUnknownCredits",
      newest_call_time AS "newestCallTime"
    FROM budget_status
  `);

  return {
    async saveLog(path, calls, state, { tools, subagents } = { tools: [], subagents: [] }) {
      return transaction(() => {
        let added = 0;
        for (const call of calls) {
          added += Number(
            insertCall.run(
              call.id, call.requestId, call.time, call.source, call.session,
              call.agent, call.kind, call.model, call.inputTokens,
              call.outputTokens, call.cacheReadTokens, call.cacheWriteTokens,
              call.reasoningTokens, call.durationMs, call.nanoAiu,
            ).changes,
          );
        }
        for (const call of tools) {
          saveTool.run(
            call.id, call.source, call.session, call.agent, Math.floor(call.startedMs / 1000),
            call.endedMs, call.tool, call.mcpServer, call.outcome,
            call.endedMs === null ? null : Math.max(0, call.endedMs - call.startedMs), call.waitMs,
          );
        }
        for (const run of subagents) {
          saveRun.run(
            run.id, run.source, run.session, run.agent, Math.floor(run.startedMs / 1000),
            run.endedMs, run.name, run.model, run.outcome, run.durationMs,
          );
        }
        if (state) saveState.run(path, state.size, state.modifiedMs, state.startTime);
        else deleteState.run(path);
        return added;
      });
    },
    async logState(path) {
      const row = readState.get(path);
      return row ? ({ ...row } as LogState) : undefined;
    },
    async monthlyTotals() {
      return readTotals.all().map((row) => ({ ...row }) as MonthlyTotals);
    },
    async saveGithubUsage({ fetchedAt, creditsUsed, resetsAt }) {
      transaction(() => {
        deleteGithubUsage.run();
        insertGithubUsage.run(fetchedAt, creditsUsed, resetsAt);
      });
    },
    async saveBudget(monthlyCredits) {
      transaction(() => {
        deleteBudget.run();
        if (monthlyCredits !== null) insertBudget.run(monthlyCredits);
      });
    },
    async budgetStatus() {
      const row = readBudgetStatus.get()!;
      return { ...row, githubCurrent: row.githubCurrent === 1 } as BudgetStatus;
    },
    async close() {
      db.close();
    },
  };
}
