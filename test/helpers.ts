import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import type { ModelCall } from "../src/store/store.ts";

export function temporaryDirectory(t: TestContext): string {
  const directory = mkdtempSync(join(tmpdir(), "usage-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

export const seconds = (iso: string): number => Date.parse(iso) / 1000;

export function madeUpCall(overrides: Partial<ModelCall> = {}): ModelCall {
  return {
    id: "request:made-up-1",
    requestId: "made-up-1",
    time: seconds("2030-03-10T12:00:00Z"),
    source: "cli",
    session: "made-up-session",
    agent: null,
    kind: "call",
    model: "made-up-model",
    inputTokens: 100,
    outputTokens: 20,
    cacheReadTokens: 60,
    cacheWriteTokens: 30,
    reasoningTokens: 5,
    durationMs: 900,
    nanoAiu: 1_500_000_000,
    ...overrides,
  };
}

// Made-up log events, in the shape of a Copilot session log.
export const sessionStart = (version = 1) => ({ type: "session.start", id: "made-up-start", data: { version } });

export const usage = (overrides: Record<string, unknown> = {}) => ({
  model: "made-up-model",
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 60,
  cacheWriteTokens: 30,
  reasoningTokens: 5,
  duration: 900,
  copilotUsage: { totalNanoAiu: 1_500_000_000 },
  ...overrides,
});

export const usageRecord = (n: number, overrides: Record<string, unknown> = {}, time = "2030-03-10T12:00:00.500Z") => ({
  type: "session.usage_record",
  id: `made-up-event-${n}`,
  timestamp: time,
  data: { usage: usage({ serviceRequestId: `made-up-request-${n}`, ...overrides }) },
});

export const compaction = (n: number, data: Record<string, unknown> = { compactionTokensUsed: usage() }) => ({
  type: "session.compaction_complete",
  id: `made-up-event-${n}`,
  timestamp: "2030-03-10T13:00:00Z",
  data,
});

/** Writes a session log under a Copilot directory; a string is written as is. */
export function writeLog(directory: string, session: string, events: (object | string)[], tail = ""): string {
  const folder = join(directory, "session-state", session);
  mkdirSync(folder, { recursive: true });
  const path = join(folder, "events.jsonl");
  const lines = events.map((event) => (typeof event === "string" ? event : JSON.stringify(event)) + "\n");
  writeFileSync(path, lines.join("") + tail);
  return path;
}
