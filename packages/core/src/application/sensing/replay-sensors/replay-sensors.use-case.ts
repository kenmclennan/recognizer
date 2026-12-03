import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { EntryOutcome } from "../../../domain/run/entry-outcome.value-object.js";
import type { PhaseRecorder } from "../../../domain/run/phase-recorder.port.js";
import type { ScanSink } from "../../../domain/run/scan-sink.port.js";
import type { ScanStaging } from "../../../domain/sensing/scan-staging.port.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { SensorFindingsFiles } from "../../../domain/sensing/sensor-findings-files.port.js";
import { SensorPlanner } from "../../../domain/sensing/sensor-planner.domain-service.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results.value-object.js";
import { SensorResultsTally } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import { SensorSelector } from "../../../domain/sensing/sensor-selector.domain-service.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type {
  ProcessControl,
  Say,
} from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { RunEntry } from "../../../domain/shared/run-entry.value-object.js";
import type { SensorRunService } from "../services/sensor-run.service.js";
import type {
  ReplayedResults,
  ReplayedScan,
  ReplaySensors,
} from "./replay-sensors.port.js";

export const REPLAY_COMMIT = "replay";

class Collected implements PhaseRecorder {
  readonly entries: RunEntry[] = [];

  start(phase: "extract" | "describe" | "measure" | "sense") {
    return { phase, entries: [] as RunEntry[] };
  }

  entry(_phase: unknown, entry: RunEntry): void {
    this.entries.push(entry);
  }

  timed(): void {}

  skip(): void {}

  removed(): void {}
}

export interface ReplaySensorsPorts {
  catalog: Pick<SensorCatalog, "sensorsInEffect" | "readRegistered">;
  config: Pick<ConfigRepository, "run">;
  process: Pick<ProcessControl, "limits">;
  running: SensorRunService;
  findings: Pick<FindingsRepository, "readOverlays">;
  files: SensorFindingsFiles;
  staging: ScanStaging;
}

export class ReplaySensorsUseCase implements ReplaySensors {
  constructor(private readonly ports: ReplaySensorsPorts) {}

  async replay(say: Say, scan: ReplayedScan): Promise<ReplayedResults> {
    const { repository } = scan;
    const staged = this.ports.staging.stage({
      scans: [...new Set(repository.files.map((file) => file.language))]
        .sort()
        .slice(0, 1)
        .map((language) => ({ language, text: scan.scanText })),
      policyText: scan.policyText,
    });

    if (staged === null) {
      throw new InvalidRequest(["cannot stage the scan: no scratch folder"]);
    }

    try {
      const failures = await this.sense(staged, repository, say);
      const results = this.results(say, staged.value, repository);

      return {
        results: this.withFailures(results, failures),
        failed: failures.size > 0,
      };
    } finally {
      this.ports.staging.discard(staged);
    }
  }

  private results(
    say: Say,
    root: string,
    repository: Repository,
  ): SensorResults {
    const { catalog, findings, files } = this.ports;
    const tally = new SensorResultsTally();
    const registered = catalog.sensorsInEffect().map(({ name }) => name);
    const at = RepositoryRoot.of(root);
    const gathered = files.gather(say, at, repository, registered);
    const hiddenKeys = new Set(
      gathered.flatMap((outcome) =>
        outcome.status === "read"
          ? outcome.hidden
              .filter((record) => record.severity === "violation")
              .flatMap((record) =>
                files.violationKeys(PluginName.parse(outcome.name), record),
              )
          : [],
      ),
    );
    const overlays = findings.readOverlays(at);
    const { results, notices } = tally.tally({
      registered,
      gathered,
      hiddenKeys,
      overlays,
      repository,
      tests: tally.needsTests(overlays)
        ? files.testsHash(at, repository)
        : null,
    });

    for (const notice of notices) {
      say("stderr", notice);
    }

    return results;
  }

  private withFailures(
    results: SensorResults,
    failures: ReadonlyMap<string, string>,
  ): SensorResults {
    return {
      ...results,
      sensors: results.sensors.map((row) =>
        failures.has(row.name)
          ? {
              name: row.name,
              status: "failed" as const,
              reason: failures.get(row.name),
            }
          : row,
      ),
      notMeasured: results.notMeasured.filter(
        (one) => !failures.has(one.sensor),
      ),
      unmeasuredParts: results.unmeasuredParts.filter(
        (one) => !failures.has(one.sensor),
      ),
    };
  }

  private async sense(
    root: RepositoryRoot,
    repository: Repository,
    say: Say,
  ): Promise<ReadonlyMap<string, string>> {
    if (this.ports.catalog.sensorsInEffect().length === 0) {
      return new Map();
    }

    const recorder = new Collected();
    const limits = this.ports.process.limits(root);
    const config = this.ports.config.run(root, false);
    const selector = new SensorSelector();
    const registered = selector.registered(
      this.ports.catalog.sensorsInEffect(),
      config,
    );
    const read = this.ports.catalog.readRegistered(
      selector.toRead(registered, "all"),
      limits,
    );
    const plan = new SensorPlanner().plan({
      selection: selector.selection(registered, "all", read, config),
      sense: "all",
      config,
      suites: undefined,
      modules: undefined,
    });

    await this.ports.running.run({
      root,
      selected: plan.selected.filter((one) => !one.runsTests),
      scope: undefined,
      commit: REPLAY_COMMIT,
      runScope: { kind: "working-tree" },
      modified: false,
      repository,
      limits,
      sink: this.sinkOf(say),
      recorder,
    });

    return new Map(
      recorder.entries.flatMap((entry) => {
        const outcome = new EntryOutcome(entry);

        return outcome.failed
          ? [[entry.name, outcome.reason("failed")] as const]
          : [];
      }),
    );
  }

  private sinkOf(say: Say): ScanSink {
    return {
      stopped: false,
      emit: () => {},
      say,
      human: say,
      flush: async () => {},
    };
  }
}
