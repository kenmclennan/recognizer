import type { PluginRunView } from "./plugin-run.entity.js";
import { DESCRIBE_KEY } from "./result-state.value-object.js";
import type { PlannedEstimates, RunView } from "./run.entity.js";

export interface RunningWork {
  readonly running: readonly string[];
  readonly started: string | null;
}

export interface PendingStart {
  readonly describe: boolean;
  readonly sense: readonly string[];
  readonly planned: PlannedEstimates | null;
  readonly window: string | null;
}

const ENDED: ReadonlySet<string> = new Set(["finished", "stopped", "failed"]);

export class RunningWorkRules {
  private constructor(
    private readonly run: RunView | null,
    private readonly pending: PendingStart | null,
  ) {}

  static of(
    run: RunView | null,
    pending: PendingStart | null,
  ): RunningWorkRules {
    return new RunningWorkRules(run, pending);
  }

  private keyOf(plugin: PluginRunView): string {
    return plugin.phase === "describe" ? DESCRIBE_KEY : plugin.name;
  }

  private activeWork(run: RunView): RunningWork {
    const listed = run.plugins.filter(
      ({ phase, state }) => phase !== "extract" && !ENDED.has(state),
    );
    const running = listed.map((plugin) => this.keyOf(plugin));
    const lastStarted = run.plugins
      .filter(({ phase, state }) => phase !== "extract" && state !== "queued")
      .at(-1);

    if (lastStarted === undefined) {
      return { running, started: null };
    }

    if (!ENDED.has(lastStarted.state)) {
      return { running, started: this.keyOf(lastStarted) };
    }

    return {
      running,
      started: running.find((key) => key !== DESCRIBE_KEY) ?? null,
    };
  }

  work(): RunningWork {
    const { run, pending } = this;

    if (run !== null && (run.state === "checking" || run.state === "running")) {
      return this.activeWork(run);
    }

    if (pending !== null) {
      return {
        running: [
          ...(pending.describe ? [DESCRIBE_KEY] : []),
          ...pending.sense,
        ],
        started: null,
      };
    }

    return { running: [], started: null };
  }
}
