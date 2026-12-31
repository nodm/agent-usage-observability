import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import type { Source } from "./adapters/copilot-logs/adapter.ts";
import { fetchGithubUsage, type GithubAccount } from "./adapters/github-quota/adapter.ts";
import { collect } from "./collect.ts";
import { ConfigError, loadConfig, locations } from "./config.ts";
import { openStore, type Store } from "./store/store.ts";
import { totalsTable } from "./totals-table.ts";

const USAGE = `Usage:
  node src/cli.ts collect [--full] [--every <interval, such as 30s, 5m or 1h>]
  node src/cli.ts totals
  node src/cli.ts quota [--every <interval>]`;

const UNITS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };

class UsageError extends Error {}

function milliseconds(interval: string): number {
  const match = /^([1-9]\d*)(ms|s|m|h)$/.exec(interval);
  const value = match ? Number(match[1]) * UNITS[match[2] as keyof typeof UNITS] : NaN;
  // Timers cannot wait longer than this.
  if (!(value <= 2 ** 31 - 1)) throw new UsageError(`not an interval: ${interval}`);
  return value;
}

async function pass(sources: Source[], store: Store, full: boolean, signal?: AbortSignal): Promise<boolean> {
  const started = performance.now();
  const { added, read, unchanged, problems } = await collect(sources, store, { full, signal });
  for (const problem of problems) console.error(problem);
  const taken = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`Added ${added} calls. Read ${read} logs, ${unchanged} unchanged, in ${taken} s.`);
  return problems.length === 0;
}

function stopSignal(): AbortSignal {
  const stop = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"] as const) process.once(name, () => stop.abort());
  return stop.signal;
}

const wait = (interval: number, stop: AbortSignal): Promise<void> =>
  sleep(interval, undefined, { signal: stop }).catch(() => {});

// Fetches GitHub's figure and saves it.
async function fetchFigure(account: GithubAccount, store: Store, signal?: AbortSignal): Promise<boolean> {
  await store.saveGithubUsage(await fetchGithubUsage(account, signal));
  console.log("Saved GitHub's figure.");
  return true;
}

// Runs a pass at once and then at the interval, until asked to stop.
async function repeat(once: () => Promise<unknown>, interval: number, stop: AbortSignal): Promise<void> {
  while (!stop.aborted) {
    try {
      await once();
    } catch (error) {
      if (!stop.aborted) console.error(`The pass failed: ${(error as Error).message}`);
    }
    await wait(interval, stop);
  }
}

function report(error: unknown): void {
  const { message } = error as Error;
  console.error(error instanceof ConfigError ? `Configuration: ${message}` : message);
}

async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { full: { type: "boolean" }, every: { type: "string" } },
  });
  const [command, ...rest] = positionals;
  if (rest.length > 0 || !["collect", "totals", "quota"].includes(command ?? "")) throw new UsageError("unknown command");
  if (command === "quota" && values.full) throw new UsageError("quota takes no --full");
  const { configFile, dataDirectory } = locations();

  if (command === "totals") {
    if (values.full || values.every) throw new UsageError("totals takes no options");
    const store = await openStore(dataDirectory);
    const totals = await store.monthlyTotals();
    await store.close();
    console.log(totals.length === 0 ? "There are no usage records yet." : totalsTable(totals));
    return 0;
  }

  const interval = values.every === undefined ? undefined : milliseconds(values.every);
  const stop = interval === undefined ? undefined : stopSignal();
  let sources: Source[];
  let account: GithubAccount | null;
  let store: Store;
  try {
    // Before the store, so that nothing is made when the configuration is wrong.
    const config = await loadConfig(configFile);
    sources = config.sources;
    account = config.github;
    if (command === "quota" && !account) throw new ConfigError(`no "github" account is set in ${configFile}`);
    store = await openStore(dataDirectory);
    // The budget is the collector's to save.
    if (command === "collect") await store.saveBudget(config.monthlyCreditBudget);
  } catch (error) {
    if (!stop) throw error;
    report(error);
    // A container that exits is started again at once, so wait first.
    await wait(interval!, stop);
    return stop.aborted ? 0 : 1;
  }
  try {
    const once = () =>
      command === "quota"
        ? fetchFigure(account!, store, stop)
        : pass(sources, store, values.full ?? false, stop);
    if (!stop) return (await once()) ? 0 : 1;
    await repeat(once, interval!, stop);
    return 0;
  } finally {
    await store.close();
  }
}

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  const { message, code } = error as NodeJS.ErrnoException;
  if (error instanceof UsageError || code?.startsWith("ERR_PARSE_ARGS")) {
    console.error(`${message}\n${USAGE}`);
    process.exitCode = 2;
  } else {
    report(error);
    process.exitCode = 1;
  }
}
