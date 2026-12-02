import {
  type Coupling,
  couplingRowsOf,
} from "../../domain/coupling-metrics.js";
import type { FindingsRepository } from "../../domain/findings-repository.js";
import { documentFreshness } from "../../domain/freshness.js";
import type { Overlay } from "../../domain/reported-overlay.js";
import type { Repository } from "../../domain/repository.js";
import type { SensorFindings } from "../../domain/sensor-findings.js";
import type { Say } from "../../domain/shared/process.port.js";
import { violationOf } from "../analysis/check-findings.js";
import { gatherFindingsFiles } from "../analysis/gather-findings-files.js";
import type { SensorsInEffect } from "../analysis/sensors-in-effect.js";
import {
  currentTestsHash,
  type TestsHashPorts,
} from "../analysis/tests-hash.js";

export interface SensorStatus {
  name: string;
  status: "ran" | "failed" | "stale" | "missing";
  reason?: string;
  reported?: true;
  out_of_date?: number;
  measured?: false;
}

export interface NotMeasured {
  sensor: string;
  state: "missing" | "stale";
}

export interface UnmeasuredPartNote {
  sensor: string;
  part: string;
  reason: string;
}

export interface SensorResults {
  documents: SensorFindings[];
  sensors: SensorStatus[];
  notMeasured: NotMeasured[];
  unmeasuredParts: UnmeasuredPartNote[];
  measured: boolean;
  coupling: Coupling;
  hiddenKeys: Set<string>;
}

export interface ReadSensorResultsPorts extends TestsHashPorts {
  catalog: SensorsInEffect;
  findings: Pick<FindingsRepository, "readAll" | "readOverlays">;
}

export function readSensorResults(
  ports: ReadSensorResultsPorts,
  say: Say,
  root: string,
  repository: Repository,
): SensorResults {
  const registered = ports.catalog.sensorsInEffect().map(({ name }) => name);
  const sensors: SensorStatus[] = [];
  const documents: SensorFindings[] = [];
  const unmeasuredParts: UnmeasuredPartNote[] = [];
  const hiddenKeys = new Set<string>();

  for (const outcome of gatherFindingsFiles(ports, say, root, repository, {
    skip: [],
    allowed: registered,
  })) {
    if (outcome.status === "read") {
      const { document, hidden, valid } = outcome;

      for (const record of hidden) {
        if (record.severity === "violation") {
          for (const key of violationOf(outcome.name, record).keys) {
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

  let tests: string | null | undefined;
  const fresh = (overlay: Overlay): boolean => {
    if (overlay.tests !== undefined && tests === undefined) {
      tests = currentTestsHash(ports, root, repository);
    }

    const judged = documentFreshness(repository, overlay, tests ?? null);

    return judged.valid && judged.outOfDate === 0;
  };
  const order = (name: string): number => {
    const at = registered.indexOf(name);

    return at === -1 ? registered.length : at;
  };
  const overlays = [...ports.findings.readOverlays(root)].sort(
    (a, b) => order(a.name) - order(b.name),
  );

  return {
    documents,
    sensors,
    notMeasured,
    unmeasuredParts,
    measured: sensors.some(
      (one) => registered.includes(one.name) && one.status === "ran",
    ),
    coupling: couplingRowsOf(overlays, repository, fresh, (line) =>
      say("stderr", line),
    ),
    hiddenKeys,
  };
}
