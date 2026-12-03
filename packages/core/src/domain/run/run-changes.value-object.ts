import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import {
  type PluginEnd,
  PluginLifecycle,
} from "./plugin-outcome.value-object.js";
import type { PluginRunView } from "./plugin-run.entity.js";
import type { RunView } from "./run.entity.js";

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

export class RunChanges {
  private constructor(
    private readonly before: RunView | null,
    private readonly after: RunView | null,
  ) {}

  static between(before: RunView | null, after: RunView | null): RunChanges {
    return new RunChanges(before, after);
  }

  private describeChanges(
    before: PluginRunView | undefined,
    after: PluginRunView,
    run: RunView,
  ): RunChange[] {
    const changes: RunChange[] = [];
    const wasStarted =
      before !== undefined && PluginLifecycle.of(before).began();

    if (PluginLifecycle.of(after).began() && !wasStarted) {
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

    if (
      PluginLifecycle.of(after).ended() &&
      !(before !== undefined && PluginLifecycle.of(before).ended())
    ) {
      changes.push({
        kind: "describe-ended",
        outcome: PluginLifecycle.of(after).endIn(run),
        reason: PluginLifecycle.of(after).failureReason(),
      });
    }

    return changes;
  }

  list(): RunChange[] {
    const { before, after } = this;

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
      const wasStarted = was !== undefined && PluginLifecycle.of(was).began();
      const wasEnded = was !== undefined && PluginLifecycle.of(was).ended();

      if (plugin.phase === "describe") {
        changes.push(...this.describeChanges(was, plugin, after));

        continue;
      }

      if (plugin.phase === "sense") {
        if (PluginLifecycle.of(plugin).began() && !wasStarted) {
          changes.push({ kind: "sense-started", name: plugin.name });
        }

        if (PluginLifecycle.of(plugin).ended() && !wasEnded) {
          changes.push({
            kind: "sense-ended",
            name: plugin.name,
            outcome: PluginLifecycle.of(plugin).endIn(after),
            reason: PluginLifecycle.of(plugin).failureReason(),
            diagnosis: plugin.failure?.diagnosis ?? null,
          });
        }

        continue;
      }

      if (PluginLifecycle.of(plugin).ended() && !wasEnded) {
        changes.push({
          kind: "extract-ended",
          name: plugin.name,
          outcome: PluginLifecycle.of(plugin).endIn(after),
          reason: PluginLifecycle.of(plugin).failureReason(),
        });
      }
    }

    return changes;
  }
}
