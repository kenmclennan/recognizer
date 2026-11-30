import type { Diagnosis } from "../../domain/diagnosis.js";
import type { SettleEnding } from "../../domain/findings-repository.js";
import type { PluginEvent } from "../../domain/plugin-event.js";
import type { DeclaredMetric } from "../../domain/reported-overlay.js";
import type { Repository } from "../../domain/repository.js";
import { entryFrom } from "../../domain/run-log-record.js";
import type { EntryWork, RunEntry } from "../../domain/run-record.js";
import type { RunScope } from "../../domain/run-scope.js";
import type { ScanSink } from "../../domain/scan-sink.js";
import {
  type RecordedRun,
  recordedOf,
} from "../../domain/sensing/recorded-run.js";
import {
  type Accumulated,
  ResultAccumulator,
} from "../../domain/sensing/result-accumulator.js";
import type { SensorFindings } from "../../domain/sensor-findings.js";
import { measuredInputs } from "../analysis/sense-structure.js";
import type { PluginLimits } from "../shared/ports/process.js";
import type { SensingPorts } from "./internal/sensing-ports.js";
import type { PlannedSensor } from "./ports/sensors.js";

export interface SenseOneInput {
  root: string;
  commit: string;
  runScope: RunScope;
  modified: boolean | null;
  repository: Repository;
  limits: PluginLimits;
  sink: ScanSink;
}

const REPORTING_ENV = { RECOGNIZER_PROTOCOL: "4" };

function declaredMetrics(metrics: unknown[] | undefined): DeclaredMetric[] {
  return (metrics ?? []).map((one) => {
    const { name, type, granularity, bad } = one as DeclaredMetric;

    return { name, type, granularity, bad };
  });
}

function moduleCount(repository: Repository): number {
  return repository.files.length;
}

export async function senseOne(
  ports: SensingPorts,
  input: SenseOneInput,
  sensor: PlannedSensor & { modules?: number },
): Promise<RunEntry> {
  const { sensors, findings, clock } = ports;
  const { root, commit, runScope: scope, sink, repository } = input;
  const { name, command, runsTests, modules } = sensor;
  const manifestCommand = sensor.manifest;
  const output = findings.findingsPath(root, name, scope);
  const began = clock.awake();
  const read =
    manifestCommand === undefined
      ? null
      : sensors.readManifest(input.limits, manifestCommand);
  const manifest = read?.ok === true ? read.manifest : null;
  const accumulator = new ResultAccumulator({
    name,
    version: manifest?.version ?? "0",
    metrics: declaredMetrics(manifest?.metrics),
    commit,
    scope,
  });
  const fallback = { modified: input.modified ?? true };
  const documentOf = (accumulated: Accumulated): SensorFindings =>
    findings.documentOfAccumulated(
      {
        ...accumulated.document,
        inputs: accumulated.document.inputs ?? measuredInputs(repository),
      },
      { name, commit },
    );
  const stage = (accumulated: Accumulated): SensorFindings => {
    const document = documentOf(accumulated);

    findings.stage(root, scope, document, accumulated.overlay);

    return document;
  };
  let staging: string | null = null;
  const take = (given: string, event: PluginEvent): void => {
    if (event.event !== "result" && event.event !== "settled") {
      accumulator.take(event);
      sink.emit({ type: "plugin", phase: "sense", name: given, data: event });

      return;
    }

    try {
      accumulator.take(event);

      if (event.event === "settled") {
        stage(accumulator.render(fallback));
      }
    } catch (error) {
      staging ??= (error as Error).message;
    }
  };
  const reporting = (): boolean =>
    accumulator.hasSettled() ||
    accumulator.hasResults() ||
    accumulator.refused() > 0;
  const run = await sensors.spawn({
    root,
    name,
    command,
    manifest: manifestCommand ?? null,
    commit,
    output,
    companion: findings.overlayPathOf(output),
    env: REPORTING_ENV,
    limits: input.limits,
    onEvent: take,
    reporting,
  });
  let { reason } = run;
  let diagnosis: Diagnosis | undefined = run.diagnosis ?? undefined;
  let incomplete = false;
  let work: EntryWork | undefined;

  if (
    reason !== null &&
    run.diagnosis !== null &&
    run.status !== null &&
    run.status !== 0 &&
    reason !== "timed out"
  ) {
    reason = run.diagnosis.line;
  }

  const noted = (recorded: RecordedRun, reported: boolean): void => {
    diagnosis = reported ? (run.diagnosis ?? undefined) : recorded.diagnosis;
    incomplete = recorded.incomplete;
    work =
      recorded.work === undefined
        ? undefined
        : { unit: recorded.work.unit, performed: recorded.work.performed };
  };

  if (reporting()) {
    const sound = reason === null;
    const refused = accumulator.refused() > 0 || staging !== null;
    const complete =
      sound &&
      !refused &&
      accumulator.hasSettled() &&
      !accumulator.hasUnsettledTail();
    const ending: SettleEnding = complete ? "complete" : "checkpoint";

    if (sound && !complete) {
      reason = refused
        ? `a result was refused: ${accumulator.firstReason() ?? staging}`
        : "the plugin ended without settling its results";
    }

    try {
      const document = stage(
        complete
          ? accumulator.complete(fallback)
          : accumulator.demoted(fallback),
      );

      findings.settle(root, scope, name, ending);
      noted(recordedOf(document), true);
    } catch (error) {
      reason ??= `could not record inputs: ${(error as Error).message}`;
    }
  } else if (reason === null) {
    try {
      const document = findings.readDocument(root, name);

      findings.save(root, {
        ...document,
        inputs: document.inputs ?? measuredInputs(repository),
      });
      noted(recordedOf(document), false);
    } catch (error) {
      reason = `could not record inputs: ${(error as Error).message}`;
    }
  }

  if (reason === null && diagnosis?.unmeasured === true) {
    reason = diagnosis.line;
  }

  const finished = clock.awake();
  const fixedFrom = run.firstWorked ?? (runsTests === true ? finished : null);
  const entry = entryFrom(name, {
    command: run.command,
    status: run.status,
    stderr: run.stderr,
    duration_ms: finished - began,
    modules: modules ?? moduleCount(repository),
    ...(fixedFrom === null ? {} : { fixed_ms: fixedFrom - began }),
    ...(incomplete ? { incomplete: true } : {}),
    ...(work === undefined ? {} : { work }),
    ...(reason === null ? { suites: run.suites } : {}),
    ...(reason === null ? {} : { reason }),
    ...(run.stopped === true ? { stopped: true } : {}),
    ...(diagnosis === undefined ? {} : { diagnosis }),
  });

  if (run.stopped === true) {
    sink.say("stderr", `stopped ${name}\n`);
  } else if (reason !== null) {
    sink.say("stderr", `failed ${name}: ${reason}\n`);
  }

  return entry;
}
