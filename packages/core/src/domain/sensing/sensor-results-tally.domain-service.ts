import type { Coupling } from "../analysis/coupling-metrics.value-object.js";
import { CouplingMetrics } from "../analysis/coupling-metrics.value-object.js";
import type { StoredOverlay } from "../analysis/findings.repository.js";
import type { Repository } from "../repository.js";
import type { SensorFindings } from "./recorded-run.value-object.js";
import type { StoredSensorResults } from "./sensor-findings-files.port.js";
import { Staleness } from "./staleness.value-object.js";

export interface SensorStatus {
  readonly name: string;
  readonly status: "ran" | "failed" | "stale" | "missing" | "not-measured";
  readonly reason?: string;
  readonly reported?: true;
  readonly out_of_date?: number;
  readonly measured?: false;
}

export type NotMeasured =
  | { readonly sensor: string; readonly state: "missing" | "stale" }
  | {
      readonly sensor: string;
      readonly state: "not-measured";
      readonly reason: string;
    };

export interface UnmeasuredPartNote {
  readonly sensor: string;
  readonly part: string;
  readonly reason: string;
}

export interface SensorResults {
  readonly documents: readonly SensorFindings[];
  readonly sensors: readonly SensorStatus[];
  readonly notMeasured: readonly NotMeasured[];
  readonly unmeasuredParts: readonly UnmeasuredPartNote[];
  readonly measured: boolean;
  readonly coupling: Coupling;
  readonly hiddenKeys: ReadonlySet<string>;
}

export interface SensorResultsFacts extends StoredSensorResults {
  readonly registered: readonly string[];
  readonly repository: Repository;
}

export interface TalliedResults {
  readonly results: SensorResults;
  readonly notices: readonly string[];
}

export class SensorResultsTally {
  needsTests(overlays: readonly StoredOverlay[]): boolean {
    return overlays.some(
      (one) => one.status === "read" && one.overlay.tests !== undefined,
    );
  }

  tally(facts: SensorResultsFacts): TalliedResults {
    const { registered, repository } = facts;
    const sensors: SensorStatus[] = [];
    const documents: SensorFindings[] = [];
    const unmeasuredParts: UnmeasuredPartNote[] = [];

    for (const outcome of facts.gathered) {
      if (outcome.status === "read") {
        const { document, hidden, valid } = outcome;

        documents.push(document);

        if (valid) {
          for (const one of document.unmeasuredParts ?? []) {
            unmeasuredParts.push({
              sensor: outcome.name,
              part: one.part,
              reason: one.reason,
            });
          }
        }

        sensors.push({
          name: outcome.name,
          status: valid ? "ran" : "stale",
          ...(valid && hidden.length > 0 ? { out_of_date: hidden.length } : {}),
          ...(outcome.reported ? { reported: true } : {}),
          ...(valid ? {} : { measured: false as const }),
        });
      } else if (outcome.status === "not-measured") {
        sensors.push({
          name: outcome.name,
          status: "not-measured",
          reason: outcome.reason,
          measured: false,
        });
      } else if (outcome.status === "invalid") {
        sensors.push({
          name: outcome.name,
          status: "failed",
          reason: outcome.reason,
        });
      }
    }

    for (const name of registered) {
      if (!sensors.some((one) => one.name === name)) {
        sensors.push({ name, status: "missing", measured: false });
      }
    }

    const notMeasured: NotMeasured[] = sensors.flatMap((one): NotMeasured[] => {
      if (!registered.includes(one.name)) {
        return [];
      }

      if (one.status === "not-measured") {
        return [
          {
            sensor: one.name,
            state: one.status,
            reason: one.reason ?? "",
          },
        ];
      }

      return one.status === "missing" || one.status === "stale"
        ? [{ sensor: one.name, state: one.status }]
        : [];
    });
    const notices = [
      ...notMeasured.map((one) =>
        one.state === "not-measured"
          ? `not measured: ${one.sensor}: ${one.reason}\n`
          : `not measured: ${one.sensor} has no current results (${one.state}): run recognizer scan --sense ${one.sensor}\n`,
      ),
      ...unmeasuredParts.map(
        (one) =>
          `not measured: ${one.sensor} did not measure ${one.part}: ${one.reason}\n`,
      ),
    ];
    const staleness = new Staleness(repository, facts.tests);

    for (const one of facts.overlays) {
      const unknown =
        one.status === "read" ? staleness.notMeasured(one.overlay) : null;

      if (unknown !== null) {
        notices.push(`not measured: ${one.name} overlay: ${unknown}\n`);
      }
    }

    const coupling = new CouplingMetrics(
      this.inOrder(facts.overlays, registered),
      repository,
      (overlay) =>
        staleness.notMeasured(overlay) === null && !staleness.stale(overlay),
      (line) => notices.push(line),
    ).coupling();

    return {
      results: {
        documents,
        sensors,
        notMeasured,
        unmeasuredParts,
        measured: sensors.some(
          (one) => registered.includes(one.name) && one.status === "ran",
        ),
        coupling,
        hiddenKeys: facts.hiddenKeys,
      },
      notices,
    };
  }

  private inOrder(
    overlays: readonly StoredOverlay[],
    registered: readonly string[],
  ): StoredOverlay[] {
    const order = (name: string): number => {
      const at = registered.indexOf(name);

      return at === -1 ? registered.length : at;
    };

    return [...overlays].sort((a, b) => order(a.name) - order(b.name));
  }
}
