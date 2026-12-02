import type { PluginRunView } from "./plugin-run.js";
import { DESCRIBE_KEY } from "./result-state.js";
import type { PlannedEstimates, RunView } from "./run.js";

export interface RunningWork {
  running: string[];
  started: string | null;
}

export interface PendingStart {
  analysis?: boolean;
  describe: boolean;
  sense: readonly string[];
  planned: PlannedEstimates | null;
  window: string | null;
}

const ENDED: ReadonlySet<string> = new Set(["finished", "stopped", "failed"]);

function keyOf(plugin: PluginRunView): string {
  return plugin.phase === "describe" ? DESCRIBE_KEY : plugin.name;
}

function activeWork(run: RunView): RunningWork {
  const listed = run.plugins.filter(
    ({ phase, state }) => phase !== "extract" && !ENDED.has(state),
  );
  const running = listed.map(keyOf);
  const lastStarted = run.plugins
    .filter(({ phase, state }) => phase !== "extract" && state !== "queued")
    .at(-1);

  if (lastStarted === undefined) {
    return { running, started: null };
  }

  if (!ENDED.has(lastStarted.state)) {
    return { running, started: keyOf(lastStarted) };
  }

  return {
    running,
    started: running.find((key) => key !== DESCRIBE_KEY) ?? null,
  };
}

export function workOf(
  run: RunView | null,
  pending: PendingStart | null,
): RunningWork {
  if (run !== null && (run.state === "checking" || run.state === "running")) {
    return activeWork(run);
  }

  if (pending !== null) {
    return {
      running: [...(pending.describe ? [DESCRIBE_KEY] : []), ...pending.sense],
      started: null,
    };
  }

  return { running: [], started: null };
}
