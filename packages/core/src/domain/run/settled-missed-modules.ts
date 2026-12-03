import type { MissedModules } from "../missed-modules.js";
import type { SensorRowState } from "../sensing/sensor-row-state.value-object.js";
import type { PluginOutcome } from "./plugin-outcome.js";
import type { RunView } from "./run.js";

export interface LiveRowFacts {
  run: Pick<RunView, "plugins"> | null;
  outcomes: Readonly<Record<string, PluginOutcome>>;
  rows: Readonly<Record<string, SensorRowState>>;
}

function isLive(name: string, facts: LiveRowFacts): boolean {
  return (
    facts.run?.plugins.some(
      (plugin) =>
        plugin.phase !== "describe" &&
        plugin.name === name &&
        (plugin.state === "queued" || plugin.state === "running"),
    ) ?? false
  );
}

function hasFailed(name: string, facts: LiveRowFacts): boolean {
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

export function settledMissedModules(
  missed: readonly MissedModules[],
  facts: LiveRowFacts,
): MissedModules[] {
  return missed.filter(
    ({ sensor }) => !isLive(sensor, facts) && !hasFailed(sensor, facts),
  );
}
