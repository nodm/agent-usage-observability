// GitHub's total of AI credits used this month, from an undocumented endpoint,
// through the user's `gh` login. The answer holds account details, so only the
// named fields are copied out, and no error quotes it.
import { execFile } from "node:child_process";
import type { GithubUsage } from "../../store/store.ts";

export type GithubAccount = { host: string; login: string };

/** Its message is safe to print. */
export class QuotaError extends Error {}

function ask(host: string, signal?: AbortSignal): Promise<string> {
  // With these set, gh writes requests and answers to its error output.
  const { GH_DEBUG, DEBUG, ...env } = process.env;
  return new Promise((resolve, reject) => {
    execFile(
      "gh",
      ["api", "--hostname", host, "copilot_internal/user"],
      { env, signal, timeout: 30_000 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        if (error.code === "ENOENT") return reject(new QuotaError("gh was not found"));
        if (error.killed) return reject(new QuotaError("gh did not answer in time"));
        const reason = stderr.split("\n")[0]!.slice(0, 200);
        reject(new QuotaError(`gh failed with exit status ${error.code}: ${reason}`));
      },
    );
  });
}

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | undefined =>
  typeof value === "object" && value !== null ? (value as Fields) : undefined;

export async function fetchGithubUsage({ host, login }: GithubAccount, signal?: AbortSignal): Promise<GithubUsage> {
  const output = await ask(host, signal);
  let answer: Fields | undefined;
  try {
    answer = fields(JSON.parse(output));
  } catch {
    // The error of JSON.parse quotes the answer, so it is dropped.
  }
  if (!answer) throw new QuotaError("GitHub's answer cannot be read");
  if (typeof answer.login !== "string") throw new QuotaError("GitHub's answer has no login");
  if (answer.login.toLowerCase() !== login.toLowerCase()) {
    throw new QuotaError("GitHub's answer is for another login than the configured one");
  }
  const creditsUsed = fields(fields(answer.quota_snapshots)?.premium_interactions)?.credits_used;
  if (typeof creditsUsed !== "number" || !Number.isFinite(creditsUsed) || creditsUsed < 0) {
    throw new QuotaError("GitHub's answer has no credits used");
  }
  const reset = answer.quota_reset_date_utc;
  const resetsAt = typeof reset === "string" ? Date.parse(reset) : NaN;
  if (Number.isNaN(resetsAt)) throw new QuotaError("GitHub's answer has no reset date");
  return { fetchedAt: Math.floor(Date.now() / 1000), creditsUsed, resetsAt: Math.floor(resetsAt / 1000) };
}
