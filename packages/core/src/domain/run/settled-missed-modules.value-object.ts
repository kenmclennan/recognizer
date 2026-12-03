import type { MissedModules } from "../sensing/missed-modules-search.value-object.js";
import type { SensorRowState } from "../sensing/sensor-row-state.value-object.js";
import type { PluginOutcome } from "./plugin-outcome.value-object.js";
import type { RunView } from "./run.entity.js";

export interface LiveRowFacts {
  readonly run: Pick<RunView, "plugins"> | null;
  readonly outcomes: Readonly<Record<string, PluginOutcome>>;
  readonly rows: Readonly<Record<string, SensorRowState>>;
}

export class SettledMissedModules {
  private constructor(private readonly facts: LiveRowFacts) {}

  static of(facts: LiveRowFacts): SettledMissedModules {
    return new SettledMissedModules(facts);
  }

  private isLive(name: string): boolean {
    const { facts } = this;

    return (
      facts.run?.plugins.some(
        (plugin) =>
          plugin.phase !== "describe" &&
          plugin.name === name &&
          (plugin.state === "queued" || plugin.state === "running"),
      ) ?? false
    );
  }

  private hasFailed(name: string): boolean {
    const { facts } = this;

    return (
      facts.outcomes[name]?.failure != null ||
      facts.rows[name] === "failed" ||
      (facts.run?.plugins.some(
        (plugin) =>
          plugin.phase !== "describe" &&
          plugin.name === name &&
          plugin.state === "failed",
      ) ??
        false)
    );
  }

  settled(missed: readonly MissedModules[]): MissedModules[] {
    return missed.filter(
      ({ sensor }) => !this.isLive(sensor) && !this.hasFailed(sensor),
    );
  }
}
