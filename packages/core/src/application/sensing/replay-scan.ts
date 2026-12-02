import type { BaselineFlags } from "../../domain/history/baseline-report.value-object.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import type { PhaseRecorder } from "../../domain/phase-recorder.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Repository } from "../../domain/repository.js";
import { EntryOutcome } from "../../domain/run/entry-outcome.js";
import type { RunEntry } from "../../domain/run-record.js";
import type { ScanSink } from "../../domain/scan-sink.js";
import type { ProcessControl, Say } from "../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import {
  type CheckAnalysis,
  type CheckReport,
  type CheckReportPorts,
  reportOver,
} from "../analysis/check-repository.js";
import type { SensingPorts } from "./internal/sensing-ports.js";
import { planSensors } from "./plan-sensors.js";
import type { ScanStaging } from "./ports/scan-staging.js";
import { readRunConfig } from "./read-run-config.js";
import {
  type ReadSensorResultsPorts,
  readSensorResults,
} from "./read-sensor-results.js";
import { runSensors } from "./run-sensors.js";
import { selectSensors } from "./select-sensors.js";

export type ReplayPorts = SensingPorts &
  Omit<ReadSensorResultsPorts, "catalog"> &
  CheckReportPorts & {
    analysis: CheckAnalysis;
    process: Pick<ProcessControl, "limits">;
    staging: ScanStaging;
  };

export interface ReplayInput {
  repository: Repository;
  scanText: string;
  rules: readonly PolicyRule[] | null;
  policyFile: string | null;
  policyText: string | null;
  baselineRoot: RepositoryRoot | null;
  flags: BaselineFlags;
}

export const REPLAY_COMMIT = "replay";

class Collected implements PhaseRecorder {
  readonly entries: RunEntry[] = [];

  start(phase: "extract" | "describe" | "measure" | "sense") {
    return { phase, entries: [] as RunEntry[] };
  }

  entry(_phase: unknown, entry: RunEntry): void {
    this.entries.push(entry);
  }

  skip(): void {}

  removed(): void {}
}

function sinkOf(say: Say): ScanSink {
  return {
    stopped: false,
    emit: () => {},
    say,
    human: say,
    flush: async () => {},
  };
}

function languagesOf(repository: Repository): string[] {
  return [...new Set(repository.files.map((file) => file.language))].sort();
}

export async function replayScan(
  ports: ReplayPorts,
  say: Say,
  input: ReplayInput,
): Promise<CheckReport> {
  const { repository, rules, policyFile, flags } = input;

  if (rules !== null && policyFile !== null) {
    ports.analysis.reportPolicyProblems("", repository, rules, say, policyFile);
  }

  const staged = ports.staging.stage({
    scans: languagesOf(repository)
      .slice(0, 1)
      .map((language) => ({ language, text: input.scanText })),
    policyText: input.policyText,
  });

  if (staged === null) {
    throw new InvalidRequest(["cannot stage the scan: no scratch folder"]);
  }

  try {
    const recorder = new Collected();

    if (ports.catalog.sensorsInEffect().length > 0) {
      const limits = ports.process.limits(RepositoryRoot.of(staged));
      const config = readRunConfig(ports, staged, false);
      const selection = selectSensors(ports, {
        root: staged,
        config,
        limits,
        sense: "all",
      });
      const plan = planSensors(ports, {
        selection,
        sense: "all",
        config,
        suitesFile: undefined,
        modulesFile: undefined,
      });

      await runSensors(ports, {
        root: staged,
        selected: plan.selected.filter((one) => !one.runsTests),
        scope: undefined,
        commit: REPLAY_COMMIT,
        runScope: { kind: "working-tree" },
        modified: false,
        repository,
        limits,
        sink: sinkOf(say),
        recorder,
      });
    }

    const results = readSensorResults(ports, say, staged, repository);
    const failures = new Map(
      recorder.entries.flatMap((entry) => {
        const outcome = new EntryOutcome(entry);

        return outcome.failed
          ? [[entry.name, outcome.reason("failed")] as const]
          : [];
      }),
    );
    const sensors = results.sensors.map((row) =>
      failures.has(row.name)
        ? {
            name: row.name,
            status: "failed" as const,
            reason: failures.get(row.name),
          }
        : row,
    );

    return reportOver(
      ports,
      {
        policy: rules,
        baselineRoot: input.baselineRoot,
        flags,
        named: [],
        rankWithoutPolicy: false,
      },
      repository,
      {
        ...results,
        sensors,
        notMeasured: results.notMeasured.filter(
          (one) => !failures.has(one.sensor),
        ),
        unmeasuredParts: results.unmeasuredParts.filter(
          (one) => !failures.has(one.sensor),
        ),
      },
      { failed: failures.size > 0 },
    );
  } finally {
    ports.staging.discard(staged);
  }
}
