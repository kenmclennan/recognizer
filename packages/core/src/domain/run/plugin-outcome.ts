import type { Diagnosis } from "../diagnosis.js";
import type { PluginRunView } from "./plugin-run.js";
import type { RunView } from "./run.js";

export interface PluginOutcome {
  failure: { reason: string; diagnosis: Diagnosis | null } | null;
  finishedAt: number;
}

export type PluginEnd = "ok" | "failed" | "stopped";

const DESCRIBE_OUTCOME_KEY = "describe";

function ended(plugin: PluginRunView): boolean {
  return (
    plugin.state === "finished" ||
    plugin.state === "failed" ||
    plugin.state === "stopped"
  );
}

function plainEnd(plugin: PluginRunView): PluginEnd {
  return plugin.state === "finished"
    ? "ok"
    : plugin.state === "stopped"
      ? "stopped"
      : "failed";
}

export function pluginEndOf(plugin: PluginRunView, run: RunView): PluginEnd {
  if (plugin.phase !== "describe") {
    return plainEnd(plugin);
  }

  const halted = plugin.state === "stopped" && run.describeHalt !== null;

  if (!halted) {
    return plainEnd(plugin);
  }

  const everyFileFailed =
    plugin.tally !== null &&
    plugin.progress !== null &&
    plugin.progress.done > 0 &&
    plugin.tally.failed === plugin.progress.done;

  return everyFileFailed ? "failed" : "ok";
}

export function outcomesAfter(
  held: Readonly<Record<string, PluginOutcome>>,
  before: RunView | null,
  after: RunView | null,
  at: number,
): Record<string, PluginOutcome> {
  const next: Record<string, PluginOutcome> = { ...held };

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
    if (plugin.phase === "extract" || !ended(plugin)) {
      continue;
    }

    const was = previous.get(`${plugin.phase}:${plugin.name}`);

    if (was !== undefined && ended(was)) {
      continue;
    }

    const end = pluginEndOf(plugin, after);
    const key =
      plugin.phase === "describe" ? DESCRIBE_OUTCOME_KEY : plugin.name;

    if (end === "stopped") {
      continue;
    }

    if (end === "ok") {
      next[key] = { failure: null, finishedAt: at };

      continue;
    }

    const reason =
      plugin.phase === "describe"
        ? (plugin.failure?.reason ??
          plugin.tally?.firstFailure?.reason ??
          "failed")
        : (plugin.failure?.reason ?? "failed");

    next[key] = {
      failure: { reason, diagnosis: plugin.failure?.diagnosis ?? null },
      finishedAt: at,
    };
  }

  return next;
}
