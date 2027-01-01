// Turns the session logs of a Copilot directory into records of model calls, tool
// calls and sub-agent runs. Only the fields of a record are copied out of an event. Nothing else from a
// log may end up in a record or a message
// (docs/adr/adr-0004-do-not-store-conversation-content.md).
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Activity, ModelCall } from "../../store/store.ts";
import { activityReader } from "./activity.ts";
import { count, fields, text, type Fields } from "./values.ts";

export type Source = {
  name: string;
  /** A Copilot directory, such as the CLI home. */
  directory: string;
  /** Calls made before this are ignored. Seconds since 1970, UTC. */
  startTime: number | null;
};

export type Problem = { line: number; reason: string };

const FORMAT_VERSION = 1;

/** The log files a source can have. A session need not have one. */
export async function listLogs(directory: string): Promise<string[]> {
  const sessions = join(directory, "session-state");
  const names = await readdir(sessions);
  return names.sort().map((name) => join(sessions, name, "events.jsonl"));
}

// A last line without a line end is still being written, so it is not returned.
async function* completeLines(path: string): AsyncGenerator<string> {
  const parts: string[] = [];
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    const text = chunk as string;
    let start = 0;
    for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n", start)) {
      parts.push(text.slice(start, end));
      yield parts.join("");
      parts.length = 0;
      start = end + 1;
    }
    parts.push(text.slice(start));
  }
}

// Returns nothing for an event that is not a model call.
function toCall(event: Fields, source: Source, session: string): ModelCall | string | undefined {
  const data = fields(event.data);
  let kind: ModelCall["kind"];
  let usage: Fields | undefined;
  let requestId: string | null;
  if (event.type === "session.usage_record") {
    kind = "call";
    usage = fields(data?.usage);
    requestId = text(usage?.serviceRequestId);
    if (!usage) return "usage record without usage";
  } else if (event.type === "session.compaction_complete") {
    kind = "compaction";
    usage = fields(data?.compactionTokensUsed);
    requestId = text(data?.serviceRequestId);
    // A compaction that failed or used no model reports no tokens.
    if (!usage) return undefined;
  } else {
    return undefined;
  }

  const eventId = text(event.id);
  const milliseconds = Date.parse(text(event.timestamp) ?? "");
  const required = {
    model: text(usage.model),
    inputTokens: count(usage.inputTokens),
    outputTokens: count(usage.outputTokens),
    cacheReadTokens: count(usage.cacheReadTokens),
    cacheWriteTokens: count(usage.cacheWriteTokens),
    duration: count(usage.duration),
  };
  const missing = Object.entries(required).filter(([, value]) => value === null).map(([name]) => name);
  if (Number.isNaN(milliseconds)) missing.push("timestamp");
  if (!requestId && !eventId) missing.push("id");
  if (missing.length > 0) return `usage event without ${missing.join(", ")}`;

  return {
    id: requestId ? `request:${requestId}` : `event:${eventId}`,
    requestId,
    time: Math.floor(milliseconds / 1000),
    source: source.name,
    session,
    agent: text(event.agentId),
    kind,
    model: required.model!,
    inputTokens: required.inputTokens!,
    outputTokens: required.outputTokens!,
    cacheReadTokens: required.cacheReadTokens!,
    cacheWriteTokens: required.cacheWriteTokens!,
    reasoningTokens: count(usage.reasoningTokens),
    durationMs: required.duration!,
    nanoAiu: count(fields(usage.copilotUsage)?.totalNanoAiu),
  };
}

export async function readLog(
  path: string,
  source: Source,
): Promise<{ calls: ModelCall[]; problems: Problem[] } & Activity> {
  const session = basename(dirname(path));
  const calls: ModelCall[] = [];
  const activity = activityReader(source.name, session);
  const problems: Problem[] = [];
  let line = 0;
  for await (const content of completeLines(path)) {
    line++;
    let event: Fields | undefined;
    try {
      event = fields(JSON.parse(content));
    } catch {
      // The error of JSON.parse quotes the line, so it is dropped.
    }
    if (line === 1 && (event?.type !== "session.start" || fields(event.data)?.version !== FORMAT_VERSION)) {
      problems.push({ line, reason: `unsupported format: no session start of version ${FORMAT_VERSION}` });
      break;
    }
    if (!event) {
      if (content.trim() !== "") problems.push({ line, reason: "line cannot be parsed" });
      continue;
    }
    const problem = activity.add(event);
    if (problem) problems.push({ line, reason: problem });
    const call = toCall(event, source, session);
    if (typeof call === "string") problems.push({ line, reason: call });
    else if (call && (source.startTime === null || call.time >= source.startTime)) calls.push(call);
  }
  const since = (source.startTime ?? -Infinity) * 1000;
  const { tools, subagents } = activity.records();
  return {
    calls,
    tools: tools.filter((call) => call.startedMs >= since),
    subagents: subagents.filter((run) => run.startedMs >= since),
    problems,
  };
}
