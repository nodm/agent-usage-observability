import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import type { Source } from "./adapters/copilot-logs/adapter.ts";
import { collect } from "./collect.ts";
import { ConfigError, loadSources, locations } from "./config.ts";
import { openStore, type Store } from "./store/store.ts";
import { totalsTable } from "./totals-table.ts";

const USAGE = `Usage:
  node src/cli.ts collect [--full] [--every <interval, such as 30s, 5m or 1h>]
  node src/cli.ts totals`;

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

// Runs a pass at once and then at the interval, until asked to stop.
async function repeat(sources: Source[], store: Store, full: boolean, interval: number): Promise<void> {
  const stop = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"] as const) process.once(name, () => stop.abort());
  while (!stop.signal.aborted) {
    try {
      await pass(sources, store, full, stop.signal);
    } catch (error) {
      console.error(`The pass failed: ${(error as Error).message}`);
    }
    await sleep(interval, undefined, { signal: stop.signal }).catch(() => {});
  }
}

async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { full: { type: "boolean" }, every: { type: "string" } },
  });
  const [command, ...rest] = positionals;
  if (rest.length > 0 || (command !== "collect" && command !== "totals")) throw new UsageError("unknown command");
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
  // Before the store, so that nothing is made when the configuration is wrong.
  const sources = await loadSources(configFile);
  const store = await openStore(dataDirectory);
  try {
    if (interval === undefined) return (await pass(sources, store, values.full ?? false)) ? 0 : 1;
    await repeat(sources, store, values.full ?? false, interval);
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
    console.error(error instanceof ConfigError ? `Configuration: ${message}` : message);
    process.exitCode = 1;
  }
}
