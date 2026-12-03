import { CouplingMetrics } from "../../../domain/analysis/coupling-metrics.value-object.js";
import type { Finding } from "../../../domain/analysis/finding.entity.js";
import type {
  FindingsRepository,
  StoredOverlay,
} from "../../../domain/analysis/findings.repository.js";
import { Freshness } from "../../../domain/analysis/freshness.value-object.js";
import type { Overlay } from "../../../domain/analysis/reported-overlay.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { SensorFindings } from "../../../domain/sensing/sensor-findings.value-object.js";
import type {
  NotMeasured,
  SensorResults,
  SensorStatus,
  UnmeasuredPartNote,
} from "../../../domain/sensing/sensor-results.value-object.js";
import type { Say } from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type GatheredFindings =
  | {
      name: string;
      status: "read";
      document: SensorFindings;
      hidden: Finding[];
      valid: boolean;
      reported?: true;
    }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "unregistered" };

export interface SensorFindingsFiles {
  gather(
    say: Say,
    root: string,
    repository: Repository,
    allowed: string[],
  ): readonly GatheredFindings[];
  violationKeys(sensor: string, record: Finding): readonly string[];
  testsHash(root: string, repository: Repository): string | null;
}

export interface SensorResultsPorts {
  catalog: Pick<SensorCatalog, "sensorsInEffect">;
  findings: Pick<FindingsRepository, "readOverlays">;
  files: SensorFindingsFiles;
}

export class SensorResultsService {
  constructor(private readonly ports: SensorResultsPorts) {}

  read(say: Say, root: string, repository: Repository): SensorResults {
    const registered = this.ports.catalog
      .sensorsInEffect()
      .map(({ name }) => name);
    const sensors: SensorStatus[] = [];
    const documents: SensorFindings[] = [];
    const unmeasuredParts: UnmeasuredPartNote[] = [];
    const hiddenKeys = new Set<string>();

    for (const outcome of this.ports.files.gather(
      say,
      root,
      repository,
      registered,
    )) {
      if (outcome.status === "read") {
        const { document, hidden, valid } = outcome;

        for (const record of hidden) {
          if (record.severity === "violation") {
            for (const key of this.ports.files.violationKeys(
              outcome.name,
              record,
            )) {
              hiddenKeys.add(key);
            }
          }
        }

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

    for (const one of notMeasured) {
      say(
        "stderr",
        `not measured: ${one.sensor} has no current results (${one.state}): run recognizer scan --sense ${one.sensor}\n`,
      );
    }

    for (const one of unmeasuredParts) {
      say(
        "stderr",
        `not measured: ${one.sensor} did not measure ${one.part}: ${one.reason}\n`,
      );
    }

    return {
      documents,
      sensors,
      notMeasured,
      unmeasuredParts,
      measured: sensors.some(
        (one) => registered.includes(one.name) && one.status === "ran",
      ),
      coupling: new CouplingMetrics(
        this.overlaysIn(root, registered),
        repository,
        this.freshness(root, repository),
        (line) => say("stderr", line),
      ).coupling(),
      hiddenKeys,
    };
  }

  private overlaysIn(root: string, registered: string[]): StoredOverlay[] {
    const order = (name: string): number => {
      const at = registered.indexOf(name);

      return at === -1 ? registered.length : at;
    };

    return [...this.ports.findings.readOverlays(RepositoryRoot.of(root))].sort(
      (a, b) => order(a.name) - order(b.name),
    );
  }

  private freshness(
    root: string,
    repository: Repository,
  ): (overlay: Overlay) => boolean {
    let tests: string | null | undefined;

    return (overlay) => {
      if (overlay.tests !== undefined && tests === undefined) {
        tests = this.ports.files.testsHash(root, repository);
      }

      const judged = new Freshness(repository, tests ?? null).of(overlay);

      return judged.valid && judged.outOfDate === 0;
    };
  }
}
