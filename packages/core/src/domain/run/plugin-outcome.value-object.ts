import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type { PluginRunView } from "./plugin-run.entity.js";
import type { RunView } from "./run.entity.js";

export interface PluginOutcome {
  readonly failure: { reason: string; diagnosis: Diagnosis | null } | null;
  readonly finishedAt: number;
}

export type PluginEnd = "ok" | "failed" | "stopped";

const DESCRIBE_OUTCOME_KEY = "describe";

export class PluginLifecycle {
  private constructor(private readonly plugin: PluginRunView) {}

  static of(plugin: PluginRunView): PluginLifecycle {
    return new PluginLifecycle(plugin);
  }

  began(): boolean {
    const { plugin } = this;

    return (
      plugin.state === "running" ||
      plugin.state === "finished" ||
      plugin.state === "failed" ||
      (plugin.state === "stopped" &&
        (plugin.progress !== null || plugin.stage !== null))
    );
  }

  ended(): boolean {
    const { plugin } = this;

    return (
      plugin.state === "finished" ||
      plugin.state === "failed" ||
      plugin.state === "stopped"
    );
  }

  failureReason(): string {
    const { plugin } = this;

    return plugin.phase === "describe"
      ? (plugin.failure?.reason ??
          plugin.tally?.firstFailure?.reason ??
          "failed")
      : (plugin.failure?.reason ?? "failed");
  }

  private plainEnd(): PluginEnd {
    const { plugin } = this;

    return plugin.state === "finished"
      ? "ok"
      : plugin.state === "stopped"
        ? "stopped"
        : "failed";
  }

  endIn(run: RunView): PluginEnd {
    const { plugin } = this;

    if (plugin.phase !== "describe") {
      return this.plainEnd();
    }

    const halted = plugin.state === "stopped" && run.describeHalt !== null;

    if (!halted) {
      return this.plainEnd();
    }

    const everyFileFailed =
      plugin.tally !== null &&
      plugin.progress !== null &&
      plugin.progress.done > 0 &&
      plugin.tally.failed === plugin.progress.done;

    return everyFileFailed ? "failed" : "ok";
  }
}

export class PluginOutcomes {
  private constructor(
    private readonly held: Readonly<Record<string, PluginOutcome>>,
  ) {}

  static of(held: Readonly<Record<string, PluginOutcome>>): PluginOutcomes {
    return new PluginOutcomes(held);
  }

  after(
    before: RunView | null,
    after: RunView | null,
    at: number,
  ): Record<string, PluginOutcome> {
    const next: Record<string, PluginOutcome> = { ...this.held };

    if (after === null) {
      return next;
    }

    const previous = new Map<string, PluginRunView>(
      before !== null && before.id === after.id
        ? before.plugins.map((plugin) => [
            `${plugin.phase}:${plugin.name}`,
            plugin,
          ])
        : [],
    );

    for (const plugin of after.plugins) {
      if (plugin.phase === "extract" || !PluginLifecycle.of(plugin).ended()) {
        continue;
      }

      const was = previous.get(`${plugin.phase}:${plugin.name}`);

      if (was !== undefined && PluginLifecycle.of(was).ended()) {
        continue;
      }

      const end = PluginLifecycle.of(plugin).endIn(after);
      const key =
        plugin.phase === "describe" ? DESCRIBE_OUTCOME_KEY : plugin.name;

      if (end === "stopped") {
        continue;
      }

      if (end === "ok") {
        next[key] = { failure: null, finishedAt: at };

        continue;
      }

      next[key] = {
        failure: {
          reason: PluginLifecycle.of(plugin).failureReason(),
          diagnosis: plugin.failure?.diagnosis ?? null,
        },
        finishedAt: at,
      };
    }

    return next;
  }
}
