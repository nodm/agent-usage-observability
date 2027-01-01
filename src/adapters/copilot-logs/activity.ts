// Joins the events about tool calls and sub-agent runs into one record each.
// Arguments, results, permission requests, descriptions and error messages are
// never copied (docs/adr/adr-0004-do-not-store-conversation-content.md).
import type { Activity, SubagentRun, ToolCall } from "../../store/store.ts";
import { count, fields, text, type Fields } from "./values.ts";

type Interval = [from: number, to: number];

const outcomeOf = (data: Fields): ToolCall["outcome"] => {
  if (data.success === true) return "ok";
  const code = fields(data.error)?.code;
  return code === "denied" || code === "rejected" ? code : "failed";
};

// The names of the required values that are absent.
const missing = (required: Record<string, unknown>): string =>
  Object.entries(required)
    .filter(([, value]) => value === null)
    .map(([name]) => name)
    .join(", ");

export function activityReader(source: string, session: string) {
  const tools = new Map<string, ToolCall>();
  const ends = new Map<string, { endedMs: number; outcome: ToolCall["outcome"] }>();
  const runs = new Map<string, SubagentRun>();
  const asked = new Map<string, { time: number; call: string | null }>();
  const waits = new Map<string, Interval[]>();

  // Returns what is wrong with an event, and nothing for one that is fine or of
  // another kind.
  function add(event: Fields): string | undefined {
    const { type } = event;
    if (typeof type !== "string") return;
    const data = fields(event.data) ?? {};
    const milliseconds = Date.parse(text(event.timestamp) ?? "");
    const time = Number.isNaN(milliseconds) ? null : milliseconds;
    const id = text(data.toolCallId);

    if (type === "tool.execution_start") {
      const tool = text(data.toolName);
      const absent = missing({ toolCallId: id, toolName: tool, timestamp: time });
      if (absent) return `tool event without ${absent}`;
      tools.set(id!, {
        id: id!, source, session, agent: text(event.agentId), startedMs: time!, endedMs: null,
        tool: tool!, mcpServer: text(data.mcpServerName), outcome: null, waitMs: 0,
      });
    } else if (type === "tool.execution_complete") {
      const success = typeof data.success === "boolean" ? data.success : null;
      const absent = missing({ toolCallId: id, success, timestamp: time });
      if (absent) return `tool event without ${absent}`;
      ends.set(id!, { endedMs: time!, outcome: outcomeOf(data) });
    } else if (type === "permission.requested" || type === "permission.completed") {
      const request = text(data.requestId);
      const absent = missing({ requestId: request, timestamp: time });
      if (absent) return `permission event without ${absent}`;
      if (type === "permission.requested") {
        asked.set(request!, { time: time!, call: text(fields(data.permissionRequest)?.toolCallId) });
        return;
      }
      // Many requests belong to no tool call, which is not a problem.
      const question = asked.get(request!);
      const call = id ?? question?.call;
      if (question && call) waits.set(call, [...(waits.get(call) ?? []), [question.time, time!]]);
    } else if (type === "subagent.started") {
      const name = text(data.agentName);
      const agent = text(event.agentId);
      const absent = missing({ toolCallId: id, agentName: name, agentId: agent, timestamp: time });
      if (absent) return `sub-agent event without ${absent}`;
      runs.set(id!, {
        id: id!, source, session, agent: agent!, startedMs: time!, endedMs: null,
        name: name!, model: text(data.model), outcome: null, durationMs: null,
      });
    } else if (type === "subagent.completed" || type === "subagent.failed") {
      const absent = missing({ toolCallId: id, timestamp: time });
      if (absent) return `sub-agent event without ${absent}`;
      const run = runs.get(id!);
      // An end whose start the log does not hold says too little to keep.
      if (!run) return;
      // A run can end twice; the values of the later end include the earlier.
      run.endedMs = time!;
      run.outcome = type === "subagent.failed" ? "failed" : data.cancelled === true ? "cancelled" : "ok";
      run.durationMs = count(data.durationMs) ?? Math.max(0, time! - run.startedMs);
      run.model = text(data.model) ?? run.model;
    }
    return;
  }

  function records(): Activity {
    for (const call of tools.values()) {
      const end = ends.get(call.id);
      if (!end) continue;
      Object.assign(call, end);
      const waited = (waits.get(call.id) ?? []).reduce(
        (sum, [from, to]) => sum + Math.max(0, Math.min(to, end.endedMs) - Math.max(from, call.startedMs)),
        0,
      );
      call.waitMs = Math.min(waited, Math.max(0, end.endedMs - call.startedMs));
    }
    return { tools: [...tools.values()], subagents: [...runs.values()] };
  }

  return { add, records };
}
