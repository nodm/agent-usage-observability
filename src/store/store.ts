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

/** The current UTC month against the budget. */
export type BudgetStatus = {
  /** Sum over the calls with known credits. */
  usedCredits: number;
  /** The last three are null when no budget is set. */
  budgetCredits: number | null;
  remainingCredits: number | null;
  percentUsed: number | null;
  callsWithUnknownCredits: number;
  /** Of any month, or null when there are no records. */
  newestCallTime: number | null;
};

export type Store = {
  /**
   * Saves the calls of one log and its read state, all or nothing, and returns
   * how many calls were new. Without a state the log is read again next time.
   */
  saveLog(path: string, calls: ModelCall[], state: LogState | undefined): Promise<number>;
  logState(path: string): Promise<LogState | undefined>;
  monthlyTotals(): Promise<MonthlyTotals[]>;
  /** Sets the monthly budget in AI credits; null removes it. */
  saveBudget(monthlyCredits: number | null): Promise<void>;
  budgetStatus(): Promise<BudgetStatus>;
  close(): Promise<void>;
};

// Step n takes a database from version n to n + 1. Released steps do not change:
// add another one. Dashboards and alerts read the views.
const upgrades = [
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
  const saveState = db.prepare(`
    INSERT INTO log_file (path, size, modified_ms, start_time) VALUES (?, ?, ?, ?)
    ON CONFLICT (path) DO UPDATE SET
      size = excluded.size,
      modified_ms = excluded.modified_ms,
      start_time = excluded.start_time
  `);
  const deleteState = db.prepare("DELETE FROM log_file WHERE path = ?");
  const readState = db.prepare(
    `SELECT size, modified_ms AS "modifiedMs", start_time AS "startTime"
     FROM log_file WHERE path = ?`,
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
  const readBudgetStatus = db.prepare(`
    SELECT used_credits AS "usedCredits",
      budget_credits AS "budgetCredits",
      remaining_credits AS "remainingCredits",
      percent_used AS "percentUsed",
      calls_with_unknown_credits AS "callsWithUnknownCredits",
      newest_call_time AS "newestCallTime"
    FROM budget_status
  `);

  return {
    async saveLog(path, calls, state) {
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
    async saveBudget(monthlyCredits) {
      transaction(() => {
        deleteBudget.run();
        if (monthlyCredits !== null) insertBudget.run(monthlyCredits);
      });
    },
    async budgetStatus() {
      return { ...readBudgetStatus.get() } as BudgetStatus;
    },
    async close() {
      db.close();
    },
  };
}
