import { CouplingMetrics } from "../analysis/coupling-metrics.value-object.js";
import type { StoredOverlay } from "../analysis/findings.repository.js";
import { Freshness } from "../analysis/freshness.value-object.js";
import type { Repository } from "../repository.js";
import type { SensorFindings } from "./sensor-findings.value-object.js";
import type { GatheredFindings } from "./sensor-findings-files.port.js";
import type {
  NotMeasured,
  SensorResults,
  SensorStatus,
  UnmeasuredPartNote,
} from "./sensor-results.value-object.js";

export interface SensorResultsFacts {
  readonly registered: readonly string[];
  readonly gathered: readonly GatheredFindings[];
  readonly hiddenKeys: Set<string>;
  readonly overlays: readonly StoredOverlay[];
  readonly repository: Repository;
  readonly tests: string | null;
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

    const notMeasured: NotMeasured[] = sensors.flatMap((one) =>
      registered.includes(one.name) &&
      (one.status === "missing" || one.status === "stale")
        ? [{ sensor: one.name, state: one.status }]
        : [],
    );
    const notices = [
      ...notMeasured.map(
        (one) =>
          `not measured: ${one.sensor} has no current results (${one.state}): run recognizer scan --sense ${one.sensor}\n`,
      ),
      ...unmeasuredParts.map(
        (one) =>
          `not measured: ${one.sensor} did not measure ${one.part}: ${one.reason}\n`,
      ),
    ];
    const freshness = new Freshness(repository, facts.tests);
    const coupling = new CouplingMetrics(
      this.inOrder(facts.overlays, registered),
      repository,
      (overlay) => {
        const judged = freshness.of(overlay);

        return judged.valid && judged.outOfDate === 0;
      },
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
