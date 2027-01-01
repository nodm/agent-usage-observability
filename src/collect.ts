// One collection pass: from the source directories into the store.
import { stat } from "node:fs/promises";
import { listLogs, readLog, type Source } from "./adapters/copilot-logs/adapter.ts";
import type { LogState, Store } from "./store/store.ts";

export type Result = {
  added: number;
  read: number;
  unchanged: number;
  /** One message for each thing that could not be read. */
  problems: string[];
};

const errorCode = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? "unknown error";

// The log may have been deleted, or the session may never have had one.
const isAbsent = (error: unknown): boolean => ["ENOENT", "ENOTDIR"].includes(errorCode(error));

const sameState = (a: LogState | undefined, b: LogState): boolean =>
  a !== undefined && a.size === b.size && a.modifiedMs === b.modifiedMs && a.startTime === b.startTime;

export async function collect(
  sources: Source[],
  store: Store,
  options: { full?: boolean; signal?: AbortSignal } = {},
): Promise<Result> {
  const result: Result = { added: 0, read: 0, unchanged: 0, problems: [] };

  for (const source of sources) {
    let logs: string[];
    try {
      logs = await listLogs(source.directory);
    } catch (error) {
      const reason = isAbsent(error) ? "has no session-state directory" : `cannot be read (${errorCode(error)})`;
      result.problems.push(`source ${source.name}: ${source.directory} ${reason}`);
      continue;
    }

    let found = 0;
    for (const path of logs) {
      if (options.signal?.aborted) return result;
      let state: LogState;
      let log: Awaited<ReturnType<typeof readLog>>;
      try {
        // Taken before reading, so that a log that grows meanwhile is read again.
        const info = await stat(path);
        found++;
        state = { size: info.size, modifiedMs: Math.floor(info.mtimeMs), startTime: source.startTime };
        if (!options.full && sameState(await store.logState(path), state)) {
          result.unchanged++;
          continue;
        }
        log = await readLog(path, source);
      } catch (error) {
        if (!isAbsent(error)) {
          found++;
          result.problems.push(`${path}: cannot be read (${errorCode(error)})`);
        }
        continue;
      }
      result.read++;
      result.added += await store.saveLog(path, log.calls, log.problems.length === 0 ? state : undefined, log);
      result.problems.push(...log.problems.map(({ line, reason }) => `${path}:${line}: ${reason}`));
    }
    // A mistyped path in a container mount gives an empty directory, not a missing one.
    if (found === 0) result.problems.push(`source ${source.name}: ${source.directory} has no session logs`);
  }
  return result;
}
