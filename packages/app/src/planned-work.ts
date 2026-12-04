import type { PlannedWork } from "./estimate-text";
import type { InstalledSensors, SensorsPort, WorkRequest } from "./sensor-run";

export type WorkScope = WorkRequest & { stamp: string };

type Slot =
  | { state: "pending" }
  | { state: "done"; work: PlannedWork | null }
  | { state: "failed"; reason: string };

export type PlannedWorkCache = {
  ensure(scope: WorkScope): void;
  answers(scopes: readonly WorkScope[]): Record<string, PlannedWork>;
  unavailable(scopes: readonly WorkScope[]): Record<string, string>;
};

export function workScopes(
  plan: {
    sense: readonly string[];
    modules: readonly string[] | null;
    suites?: Record<string, string[]>;
  },
  installed: InstalledSensors | null,
  stamp: string,
): WorkScope[] {
  if (installed?.status !== "ok") {
    return [];
  }

  return plan.sense
    .filter((name) =>
      installed.sensors.some(
        (one) => one.name === name && one.plannedWork !== undefined,
      ),
    )
    .map((name) => ({
      sensor: name,
      modules: plan.modules,
      suites: plan.suites?.[name] ?? null,
      stamp,
    }));
}

export function declaredLogPath(
  installed: InstalledSensors | null,
): string | null {
  if (installed?.status !== "ok") {
    return null;
  }

  return (
    installed.sensors.find((one) => one.runsTests && one.logPath !== undefined)
      ?.logPath ?? null
  );
}

export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;

  for (let at = 0; at < text.length; at += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193) >>> 0;
  }

  return hash.toString(16);
}

export function workKey(scope: WorkScope): string {
  return JSON.stringify([
    scope.sensor,
    scope.modules === null ? null : [...scope.modules].sort(),
    scope.suites === null ? null : [...scope.suites].sort(),
    scope.stamp,
  ]);
}

export function createPlannedWork(
  port: Pick<SensorsPort, "plannedWork">,
  changed: () => void,
): PlannedWorkCache {
  const slots = new Map<string, Slot>();

  return {
    ensure(scope) {
      const key = workKey(scope);

      if (slots.has(key)) {
        return;
      }

      slots.set(key, { state: "pending" });

      const { stamp: _stamp, ...request } = scope;

      port.plannedWork(request).then(
        (work) => {
          slots.set(key, { state: "done", work });
          changed();
        },
        (error: unknown) => {
          slots.set(key, {
            state: "failed",
            reason: error instanceof Error ? error.message : String(error),
          });
          changed();
        },
      );
    },
    answers(scopes) {
      const found: Record<string, PlannedWork> = {};

      for (const scope of scopes) {
        const slot = slots.get(workKey(scope));

        if (slot?.state === "done" && slot.work !== null) {
          found[scope.sensor] = slot.work;
        }
      }

      return found;
    },
    unavailable(scopes) {
      const found: Record<string, string> = {};

      for (const scope of scopes) {
        const slot = slots.get(workKey(scope));

        if (slot?.state === "failed") {
          found[scope.sensor] = slot.reason;
        }
      }

      return found;
    },
  };
}
