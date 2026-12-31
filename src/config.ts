// The user's settings, and where the project keeps its files.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { Source } from "./adapters/copilot-logs/adapter.ts";
import type { GithubAccount } from "./adapters/github-quota/adapter.ts";

const APP = "agent-usage-observability";

export class ConfigError extends Error {}

export function locations(env: NodeJS.ProcessEnv = process.env, home = homedir()) {
  return {
    configFile: join(env.XDG_CONFIG_HOME || join(home, ".config"), APP, "config.json"),
    dataDirectory: join(env.XDG_DATA_HOME || join(home, ".local", "share"), APP),
  };
}

// A time without a zone would be read in the machine's own.
const TIME_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

// Date.parse reads 30 February as 2 March.
function dayExists(day: string): boolean {
  const date = new Date(day);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

function object(value: unknown, what: string, keys: string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ConfigError(`${what} must be an object`);
  }
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) throw new ConfigError(`${what} has an unknown setting "${unknown}"`);
  return value as Record<string, unknown>;
}

function parseSource(value: unknown, what: string, home: string): Source {
  const { name, directory, startTime } = object(value, what, ["name", "directory", "startTime"]);
  if (typeof name !== "string" || name === "") throw new ConfigError(`${what} needs a name`);
  if (typeof directory !== "string") throw new ConfigError(`${what} needs a directory`);
  const path = directory === "~" || directory.startsWith("~/") ? join(home, directory.slice(1)) : directory;
  if (!isAbsolute(path)) throw new ConfigError(`${what}: the directory must be absolute or start with "~/"`);
  if (startTime === undefined) return { name, directory: path, startTime: null };
  const valid = typeof startTime === "string" && TIME_WITH_ZONE.test(startTime) && dayExists(startTime.slice(0, 10));
  const milliseconds = valid ? Date.parse(startTime) : NaN;
  if (Number.isNaN(milliseconds)) {
    throw new ConfigError(`${what}: startTime must be a time with a zone, such as "2030-01-31T09:00:00Z"`);
  }
  return { name, directory: path, startTime: Math.floor(milliseconds / 1000) };
}

export type Config = {
  sources: Source[];
  /** In AI credits, or null when none is set. */
  monthlyCreditBudget: number | null;
  /** Whose figure to ask GitHub for, or null to ask for none. */
  github: GithubAccount | null;
};

function parseSources(value: unknown, home: string): Source[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ConfigError(`"sources" must be a list with at least one source`);
  }
  const result = value.map((source, index) => parseSource(source, `source ${index + 1}`, home));
  const names = result.map((source) => source.name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) throw new ConfigError(`two sources are named "${repeated}"`);
  return result;
}

function parseBudget(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new ConfigError(`"monthlyCreditBudget" must be a number above zero`);
  }
  return value;
}

// Letters, digits and hyphens between dots, so that it cannot pass for an option.
const HOST_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

function parseGithub(value: unknown): GithubAccount {
  const { host, login } = object(value, `"github"`, ["host", "login"]);
  if (typeof host !== "string" || !HOST_NAME.test(host)) {
    throw new ConfigError(`"github" needs a host name, such as "github.com"`);
  }
  if (typeof login !== "string" || login === "") throw new ConfigError(`"github" needs a login`);
  return { host, login };
}

/** The configuration; without a list of sources, the Copilot CLI home. */
export async function loadConfig(configFile: string, home = homedir()): Promise<Config> {
  const cliHome: Source[] = [{ name: "cli", directory: join(home, ".copilot"), startTime: null }];
  const defaults: Config = { sources: cliHome, monthlyCreditBudget: null, github: null };
  let content: string;
  try {
    content = await readFile(configFile, "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") return defaults;
    throw new ConfigError(`${configFile} cannot be read (${code})`);
  }

  try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (error) {
      throw new ConfigError(`not valid JSON: ${(error as Error).message}`);
    }
    const settings = object(parsed, "the configuration", ["sources", "monthlyCreditBudget", "github"]);
    const { sources, monthlyCreditBudget: budget, github } = settings;
    return {
      sources: sources === undefined ? cliHome : parseSources(sources, home),
      monthlyCreditBudget: budget === undefined ? null : parseBudget(budget),
      github: github === undefined ? null : parseGithub(github),
    };
  } catch (error) {
    if (error instanceof ConfigError) throw new ConfigError(`${configFile}: ${error.message}`);
    throw error;
  }
}
