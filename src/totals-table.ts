// The monthly totals as a text table.
import type { MonthlyTotals } from "./store/store.ts";

type Counts = Omit<MonthlyTotals, "month" | "source">;

function sum(rows: Counts[]): Counts {
  return rows.reduce((total, row) => ({
    calls: total.calls + row.calls,
    inputTokens: total.inputTokens + row.inputTokens,
    outputTokens: total.outputTokens + row.outputTokens,
    cacheReadTokens: total.cacheReadTokens + row.cacheReadTokens,
    cacheWriteTokens: total.cacheWriteTokens + row.cacheWriteTokens,
    credits: total.credits === null && row.credits === null ? null : (total.credits ?? 0) + (row.credits ?? 0),
    callsWithUnknownCredits: total.callsWithUnknownCredits + row.callsWithUnknownCredits,
  }));
}

const whole = (value: number): string => value.toLocaleString("en-US");

function credits({ credits, callsWithUnknownCredits: unknown }: Counts): string {
  const known =
    credits === null
      ? "unknown"
      : credits.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return unknown === 0 ? known : `${known} (${whole(unknown)} ${unknown === 1 ? "call" : "calls"} not included)`;
}

export function totalsTable(totals: MonthlyTotals[]): string {
  const heading = ["Month", "Source", "Calls", "Input", "Output", "Cache read", "Cache write", "AI credits"];
  const line = (month: string, source: string, counts: Counts): string[] => [
    month,
    source,
    whole(counts.calls),
    whole(counts.inputTokens),
    whole(counts.outputTokens),
    whole(counts.cacheReadTokens),
    whole(counts.cacheWriteTokens),
    credits(counts),
  ];
  const rows = [heading];
  for (const [month, sources] of Map.groupBy(totals, (row) => row.month)) {
    rows.push(...sources.map((row) => line(month, row.source, row)));
    rows.push(line(month, "total", sum(sources)));
  }
  const widths = heading.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  // Names are aligned left, numbers right; the last column is left as it is.
  const aligned = rows.map((row) =>
    row
      .map((cell, column) => {
        if (column === row.length - 1) return cell;
        return column < 2 ? cell.padEnd(widths[column]!) : cell.padStart(widths[column]!);
      })
      .join("  "),
  );
  return [...aligned, "", "Input includes cache reads and writes. Months are in UTC."].join("\n");
}
