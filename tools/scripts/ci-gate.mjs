import { fileURLToPath } from "node:url";

export const GATE_NAME = "ci-gate";
export const POLL_INTERVAL_MS = 30_000;
export const TIMEOUT_MS = 90 * 60_000;

const FAILING = new Set([
  "failure",
  "cancelled",
  "timed_out",
  "action_required",
]);

export function decide(runs, gateName = GATE_NAME) {
  const others = runs.filter((run) => run.name !== gateName);
  const pending = others.filter((run) => run.status !== "completed");

  if (pending.length > 0) {
    return { verdict: "wait", names: pending.map((run) => run.name) };
  }

  const failed = others.filter((run) => FAILING.has(run.conclusion));

  if (failed.length > 0) {
    return { verdict: "fail", names: failed.map((run) => run.name) };
  }

  return { verdict: "pass", names: [] };
}

export async function fetchRuns(repository, sha, token, fetcher = fetch) {
  const runs = [];

  for (let page = 1; ; page += 1) {
    const response = await fetcher(
      `https://api.github.com/repos/${repository}/actions/runs?head_sha=${sha}&per_page=100&page=${page}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
        },
      },
    );

    if (!response.ok) {
      throw new Error(`workflow-runs request failed: ${response.status}`);
    }

    const body = await response.json();

    runs.push(...body.workflow_runs);

    if (runs.length >= body.total_count || body.workflow_runs.length === 0) {
      return runs;
    }
  }
}

export async function waitForVerdict({
  read,
  sleep,
  intervalMs = POLL_INTERVAL_MS,
  timeoutMs = TIMEOUT_MS,
}) {
  let waited = 0;

  for (;;) {
    const result = decide(await read());

    if (result.verdict !== "wait") {
      return result;
    }

    if (waited >= timeoutMs) {
      return { verdict: "timeout", names: result.names };
    }

    await sleep(intervalMs);
    waited += intervalMs;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [repository, sha] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN;

  if (!repository || !sha || !token) {
    throw new Error("usage: GITHUB_TOKEN=... ci-gate.mjs <owner/repo> <sha>");
  }

  const result = await waitForVerdict({
    read: () => fetchRuns(repository, sha, token),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  if (result.verdict === "pass") {
    process.stdout.write("every other workflow run on the head passed\n");
  } else {
    const reason =
      result.verdict === "timeout"
        ? "still running after the timeout"
        : "did not pass";

    process.stderr.write(`${reason}: ${result.names.join(", ")}\n`);
    process.exit(1);
  }
}
