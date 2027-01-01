// The values of a log event are of unknown type until checked.
export type Fields = Record<string, unknown>;

export const fields = (value: unknown): Fields | undefined =>
  typeof value === "object" && value !== null ? (value as Fields) : undefined;

export const text = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

export const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
