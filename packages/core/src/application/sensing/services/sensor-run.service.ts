import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { PluginEvent } from "../../../domain/plugins/plugin-event.event.js";
import type { Repository } from "../../../domain/repository.js";
import type { PhaseRecorder } from "../../../domain/run/phase-recorder.port.js";
import type { ScanSink } from "../../../domain/run/scan-sink.port.js";
import { BrokenSensor } from "../../../domain/sensing/broken-sensor.value-object.js";
import { DeclaredMetrics } from "../../../domain/sensing/declared-metrics.value-object.js";
import { MeasuredFiles } from "../../../domain/sensing/measured-files.value-object.js";
import type { SensorFindings } from "../../../domain/sensing/recorded-run.value-object.js";
import { RecordedRun } from "../../../domain/sensing/recorded-run.value-object.js";
import {
  type Accumulated,
  ResultAccumulator,
} from "../../../domain/sensing/result-accumulator.entity.js";
import { SensorEnding } from "../../../domain/sensing/sensor-ending.value-object.js";
import type { PlannedSensor } from "../../../domain/sensing/sensor-planner.domain-service.js";
import type {
  RunSensorsInput,
  Sensors,
} from "../../../domain/sensing/sensors.port.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { RunEntry } from "../../../domain/shared/run-entry.value-object.js";
import type { RunScope } from "../../../domain/shared/run-scope.value-object.js";

export interface SenseOneInput {
  readonly root: RepositoryRoot;
  readonly commit: string;
  readonly runScope: RunScope;
  readonly modified: boolean | null;
  readonly repository: Repository;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
}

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
        const broken = new BrokenSensor(one, one.broken.reason);

        sink.say("stderr", broken.line());
        recorder.entry(phase, broken.entry());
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
    let accumulator = ResultAccumulator.of({
      name,
      version: manifest?.version ?? "0",
      metrics: new DeclaredMetrics(manifest?.metrics).list(),
      commit,
      scope,
    });
    const fallback = { modified: input.modified ?? true };
    const stage = (accumulated: Accumulated): SensorFindings => {
      const document = findings.documentOfAccumulated(
        {
          ...accumulated.document,
          inputs:
            accumulated.document.inputs ??
            new MeasuredFiles(repository, null).inputs(),
        },
        { name, commit },
      );

      findings.stage(root, scope, document, accumulated.overlay);

      return document;
    };
    let staging: string | null = null;
    const take = (given: string, event: PluginEvent): void => {
      const taken = accumulator.take(event);
      const refused = taken.refused() > accumulator.refused();

      accumulator = taken;

      if (event.event !== "result" && event.event !== "settled") {
        sink.emit({ type: "plugin", phase: "sense", name: given, data: event });

        return;
      }

      if (refused || event.event !== "settled") {
        return;
      }

      try {
        stage(accumulator.render(fallback));
      } catch (error) {
        staging ??= (error as Error).message;
      }
    };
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
      reporting: () => accumulator.reporting(),
    });
    let ending = SensorEnding.of(name, run, runsTests);

    if (accumulator.reporting()) {
      const settling = accumulator.ending(ending.sound(), staging);

      ending = ending.failedUnlessAlready(settling.reason);

      try {
        const document = stage(
          settling.complete
            ? accumulator.complete(fallback)
            : accumulator.demoted(fallback),
        );

        findings.settle(root, scope, plugin, settling.ending);
        ending = ending.recorded(RecordedRun.of(document), true);
      } catch (error) {
        ending = ending.failedUnlessAlready(
          `could not record inputs: ${(error as Error).message}`,
        );
      }
    } else if (ending.sound()) {
      try {
        const document = findings.readDocument(root, plugin);

        findings.save(root, {
          ...document,
          inputs:
            document.inputs ?? new MeasuredFiles(repository, null).inputs(),
        });
        ending = ending.recorded(RecordedRun.of(document), false);
      } catch (error) {
        ending = ending.failedUnlessAlready(
          `could not record inputs: ${(error as Error).message}`,
        );
      }
    }

    const entry = ending.entry({
      began,
      finished: clock.awake(),
      modules: modules ?? repository.files.length,
    });
    const line = ending.line();

    if (line !== null) {
      sink.say("stderr", line);
    }

    return entry;
  }
}
