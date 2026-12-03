import type { Diagnosis } from "../../../domain/analysis/diagnosis.value-object.js";
import type {
  FindingsRepository,
  SettleEnding,
} from "../../../domain/analysis/findings.repository.js";
import type { DeclaredMetric } from "../../../domain/analysis/reported-overlay.value-object.js";
import type { PluginEvent } from "../../../domain/plugins/plugin-event.event.js";
import { TimedEntry } from "../../../domain/run/run-record.value-object.js";
import { MeasuredFiles } from "../../../domain/sensing/measured-files.value-object.js";
import { RecordedRun } from "../../../domain/sensing/recorded-run.value-object.js";
import {
  type Accumulated,
  ResultAccumulator,
} from "../../../domain/sensing/result-accumulator.entity.js";
import type { SensorFindings } from "../../../domain/sensing/sensor-findings.value-object.js";
import type { PlannedSensor } from "../../../domain/sensing/sensor-plan.value-object.js";
import type {
  RunSensorsInput,
  SenseOneInput,
} from "../../../domain/sensing/sensor-run.value-object.js";
import type { Sensors } from "../../../domain/sensing/sensors.port.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type {
  EntryWork,
  RunEntry,
} from "../../../domain/shared/run-entry.value-object.js";

const REPORTING_ENV = { RECOGNIZER_PROTOCOL: "4" };

export interface SensorRunPorts {
  sensors: Pick<Sensors, "readManifest" | "spawn">;
  findings: Pick<
    FindingsRepository,
    | "findingsPath"
    | "documentOfAccumulated"
    | "stage"
    | "settle"
    | "readDocument"
    | "save"
  >;
  clock: Clock;
}

export class SensorRunService {
  constructor(private readonly ports: SensorRunPorts) {}

  async run(input: RunSensorsInput): Promise<void> {
    const { clock } = this.ports;
    const {
      root,
      selected,
      scope,
      commit,
      runScope,
      modified,
      repository,
      limits,
      sink,
      recorder,
    } = input;
    const phase = recorder.start("sense");

    sink.emit({
      type: "phase",
      phase: "sense",
      detail: { total: selected.length },
    });

    const senseFrom = clock.awake();

    const runnable = selected.filter((one) => one.broken === undefined);

    for (const one of selected) {
      if (one.broken !== undefined) {
        sink.say("stderr", `${one.name}: ${one.broken.reason}\n`);

        recorder.entry(phase, {
          name: one.name,
          command: one.manifest ?? one.command,
          status: null,
          outcome: "failed",
          duration_ms: 0,
          reason: one.broken.reason,
          stderr: "",
        });
      }
    }

    for (const one of runnable) {
      sink.emit({ type: "start", phase: "sense", name: one.name });

      const entry = await this.senseOne(
        {
          root,
          commit: commit ?? "",
          runScope,
          modified,
          repository,
          limits,
          sink,
        },
        {
          ...one,
          ...(scope !== undefined && one.scoped
            ? { modules: scope.names.length }
            : {}),
        },
      );

      recorder.entry(phase, entry);
    }

    if (sink.stopped) {
      return;
    }

    recorder.timed(phase, clock.awake() - senseFrom);
  }

  private async senseOne(
    input: SenseOneInput,
    sensor: PlannedSensor & { modules?: number },
  ): Promise<RunEntry> {
    const { sensors, findings, clock } = this.ports;
    const { root, commit, runScope: scope, sink, repository } = input;
    const { name, command, runsTests, modules } = sensor;
    const plugin = PluginName.of(name);
    const manifestCommand = sensor.manifest;
    const output = findings.findingsPath(root, plugin, scope).value;
    const began = clock.awake();
    const read =
      manifestCommand === undefined
        ? null
        : sensors.readManifest(input.limits, manifestCommand);
    const manifest = read?.ok === true ? read.manifest : null;
    const accumulator = new ResultAccumulator({
      name,
      version: manifest?.version ?? "0",
      metrics: this.declaredMetrics(manifest?.metrics),
      commit,
      scope,
    });
    const fallback = { modified: input.modified ?? true };
    const documentOf = (accumulated: Accumulated): SensorFindings =>
      findings.documentOfAccumulated(
        {
          ...accumulated.document,
          inputs:
            accumulated.document.inputs ??
            new MeasuredFiles(repository, null).inputs(),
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
      scope,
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

        findings.settle(root, scope, plugin, ending);
        noted(RecordedRun.of(document), true);
      } catch (error) {
        reason ??= `could not record inputs: ${(error as Error).message}`;
      }
    } else if (reason === null) {
      try {
        const document = findings.readDocument(root, plugin);

        findings.save(root, {
          ...document,
          inputs:
            document.inputs ?? new MeasuredFiles(repository, null).inputs(),
        });
        noted(RecordedRun.of(document), false);
      } catch (error) {
        reason = `could not record inputs: ${(error as Error).message}`;
      }
    }

    if (reason === null && diagnosis?.unmeasured === true) {
      reason = diagnosis.line;
    }

    const finished = clock.awake();
    const fixedFrom = run.firstWorked ?? (runsTests === true ? finished : null);
    const entry = TimedEntry.of(name, {
      command: run.command,
      status: run.status,
      stderr: run.stderr,
      duration_ms: finished - began,
      modules: modules ?? repository.files.length,
      ...(fixedFrom === null ? {} : { fixed_ms: fixedFrom - began }),
      ...(incomplete ? { incomplete: true } : {}),
      ...(work === undefined ? {} : { work }),
      ...(reason === null ? { suites: run.suites } : {}),
      ...(reason === null ? {} : { reason }),
      ...(run.stopped === true ? { stopped: true } : {}),
      ...(diagnosis === undefined ? {} : { diagnosis }),
    }).entry();

    if (run.stopped === true) {
      sink.say("stderr", `stopped ${name}\n`);
    } else if (reason !== null) {
      sink.say("stderr", `failed ${name}: ${reason}\n`);
    }

    return entry;
  }

  private declaredMetrics(metrics: unknown[] | undefined): DeclaredMetric[] {
    return (metrics ?? []).map((one) => {
      const { name, type, granularity, bad } = one as DeclaredMetric;

      return { name, type, granularity, bad };
    });
  }
}
