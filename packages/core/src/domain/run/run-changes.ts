import type { Diagnosis } from "../diagnosis.js";
import {
  type PluginEnd,
  pluginBegan,
  pluginEnded,
  pluginEndOf,
  pluginFailureReason,
} from "./plugin-outcome.js";
import type { PluginRunView } from "./plugin-run.js";
import type { RunView } from "./run.js";

export type RunChange =
  | { kind: "describe-started"; total: number }
  | { kind: "described" }
  | { kind: "describe-ended"; outcome: PluginEnd; reason: string }
  | { kind: "sense-started"; name: string }
  | {
      kind: "sense-ended";
      name: string;
      outcome: PluginEnd;
      reason: string;
      diagnosis: Diagnosis | null;
    }
  | { kind: "extract-ended"; name: string; outcome: PluginEnd; reason: string };

function describeChanges(
  before: PluginRunView | undefined,
  after: PluginRunView,
  run: RunView,
): RunChange[] {
  const changes: RunChange[] = [];
  const wasStarted = before !== undefined && pluginBegan(before);

  if (pluginBegan(after) && !wasStarted) {
    changes.push({
      kind: "describe-started",
      total: after.progress?.total ?? 0,
    });
  }

  const added =
    (after.progress?.done ?? 0) -
    (wasStarted ? (before.progress?.done ?? 0) : 0);

  for (let at = 0; at < added; at += 1) {
    changes.push({ kind: "described" });
  }

  if (pluginEnded(after) && !(before !== undefined && pluginEnded(before))) {
    changes.push({
      kind: "describe-ended",
      outcome: pluginEndOf(after, run),
      reason: pluginFailureReason(after),
    });
  }

  return changes;
}

export function runChangesBetween(
  before: RunView | null,
  after: RunView | null,
): RunChange[] {
  if (after === null) {
    return [];
  }

  const previous = new Map<string, PluginRunView>(
    before !== null && before.id === after.id
      ? before.plugins.map((plugin) => [
          `${plugin.phase}:${plugin.name}`,
          plugin,
        ])
      : [],
  );
  const changes: RunChange[] = [];

  for (const plugin of after.plugins) {
    const was = previous.get(`${plugin.phase}:${plugin.name}`);
    const wasStarted = was !== undefined && pluginBegan(was);
    const wasEnded = was !== undefined && pluginEnded(was);

    if (plugin.phase === "describe") {
      changes.push(...describeChanges(was, plugin, after));

      continue;
    }

    if (plugin.phase === "sense") {
      if (pluginBegan(plugin) && !wasStarted) {
        changes.push({ kind: "sense-started", name: plugin.name });
      }

      if (pluginEnded(plugin) && !wasEnded) {
        changes.push({
          kind: "sense-ended",
          name: plugin.name,
          outcome: pluginEndOf(plugin, after),
          reason: pluginFailureReason(plugin),
          diagnosis: plugin.failure?.diagnosis ?? null,
        });
      }

      continue;
    }

    if (pluginEnded(plugin) && !wasEnded) {
      changes.push({
        kind: "extract-ended",
        name: plugin.name,
        outcome: pluginEndOf(plugin, after),
        reason: pluginFailureReason(plugin),
      });
    }
  }

  return changes;
}
