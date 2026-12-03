import type { ConfigDocument } from "../../../domain/configuration/config-document.entity.js";
import type {
  DescribeFilesInput,
  DescribeOutcome,
  FindDescriberGapsInput,
} from "../../../domain/describing/describe-files.value-object.js";
import type { DescribingSettings } from "../../../domain/describing/describing-settings.value-object.js";
import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import { EntryOutcome } from "../../../domain/run/entry-outcome.value-object.js";
import { Invocation } from "../../../domain/run/invocation.value-object.js";
import type { RunLogRepository } from "../../../domain/run/run-log.repository.js";
import type { ScanOutcome } from "../../../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../../../domain/run/scan-request.value-object.js";
import {
  InvalidRequest,
  ScanRequests,
} from "../../../domain/run/scan-request.value-object.js";
import type { DetectLanguagesInput } from "../../../domain/scanning/detected-languages.value-object.js";
import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";
import type {
  ScannerDiscovery,
  ScannerSetup,
} from "../../../domain/scanning/scanners.port.js";
import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import { InstallLines } from "../../../domain/sensing/install-lines.value-object.js";
import type {
  CommitGapsInput,
  ProgramGapsInput,
  ReadinessInput,
} from "../../../domain/sensing/sensor-gaps.value-object.js";
import type {
  PlannedSensor,
  SensorPlan,
  SensorPlanInput,
  SensorSelection,
  SensorSelectionInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import type { RunSensorsInput } from "../../../domain/sensing/sensor-run.value-object.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { ProcessControl } from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  HeldLock,
  ScanLock,
} from "../../../domain/shared/scan-lock.port.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";
import type { FlowContextService } from "./flow-context.service.js";
import { RunRecorderService } from "./run-recorder.service.js";

export interface RunPhases {
  discoverScanners(): ScannerDiscovery;
  readScannerSetup(root: string): ScannerSetup;
  readRunConfig(root: string, skipRetired: boolean): ConfigDocument | null;
  locateDescriber(root: string): LocatedDescriber;
  selectSensors(input: SensorSelectionInput): SensorSelection;
  planSensors(input: SensorPlanInput): SensorPlan;
  detectLanguages(input: DetectLanguagesInput): string[];
  findLanguageGaps(detected: string[]): Gap[];
  describingSettings(
    describer: NonNullable<LocatedDescriber["describer"]>,
    root: string,
  ): DescribingSettings;
  findCommitGaps(input: CommitGapsInput): Gap[];
  findDescriberGaps(input: FindDescriberGapsInput): Gap[];
  findProgramGaps(input: ProgramGapsInput): Gap[];
  isDescriberRegistered(located: LocatedDescriber): boolean;
  findReadinessGaps(input: ReadinessInput): Gap[];
  extractScans(
    input: ExtractScansInput,
  ): Promise<ExtractOutcome> | ExtractOutcome;
  describeFiles(input: DescribeFilesInput): Promise<DescribeOutcome>;
  runSensors(input: RunSensorsInput): Promise<void>;
}

export interface RunPorts {
  git: Git;
  structure: StructureRepository;
  lock: ScanLock;
  runLog: RunLogRepository;
  clock: Clock;
  process: ProcessControl;
}

export interface RunStep {
  kind: "extract" | "describe" | "sense";
  invoke: () => unknown;
}

export class ScanFlowService {
  constructor(
    private readonly ports: RunPorts,
    private readonly phases: RunPhases,
  ) {}

  *flow(
    request: ScanRequest,
    ctx: FlowContextService,
  ): Generator<RunStep, ScanOutcome, unknown> {
    const { ports, phases } = this;
    const { git, structure, lock, runLog: runLogs, clock } = ports;
    const root = request.repository;
    const sense = request.sensors;
    const describeOn = request.describe !== false;
    const senseNames = Array.isArray(sense) ? sense.map((one) => one.name) : [];
    const wantsConfig = describeOn || sense !== null;
    const startedAt = clock.now();
    const discovery = phases.discoverScanners();
    const limits = ports.process.limits(RepositoryRoot.of(root));
    let named: Record<string, string> = {};
    let install: Record<string, string> = {};
    let located: LocatedDescriber = { describer: null };
    let selected: PlannedSensor[] = [];
    let chosen: Record<string, string[]> = {};
    let folderKnown = false;

    try {
      if (!structure.exists(root)) {
        throw new InvalidRequest([`repository is not a directory: ${root}`]);
      }

      folderKnown = true;

      const faults = ScanRequests.of(request).faults();

      if (faults.length > 0) {
        throw new InvalidRequest(faults);
      }

      const setup = phases.readScannerSetup(root);

      named = setup.scanners;

      const config = phases.readRunConfig(root, request.ignoreRetiredConfig);

      if (describeOn) {
        located = phases.locateDescriber(root);
      }

      const selection = phases.selectSensors({
        root: RepositoryRoot.of(root),
        config,
        limits,
        sense,
      });

      install = InstallLines.of(selection, located).lines;

      const plan = phases.planSensors({
        selection,
        sense,
        config,
        suitesFile: request.suitesFile,
        modulesFile: request.modules?.file,
      });

      selected = plan.selected;
      chosen = plan.chosen;
    } catch (error) {
      if (ctx.takeLock && folderKnown) {
        try {
          const acquired = lock.acquire(RepositoryRoot.of(root), {
            sensors: senseNames,
            describe: describeOn,
          });

          if (acquired.ok) {
            acquired.lock.crashed(error);
            acquired.lock.release();
          }
        } catch {
          throw error;
        }
      }

      throw error;
    }

    if (ctx.takeLock) {
      const acquired = lock.acquire(RepositoryRoot.of(root), {
        sensors: selected.map((one) => one.name),
        describe: describeOn,
        suites: chosen,
      });

      if (!acquired.ok) {
        ctx.say("stderr", acquired.text);

        return { status: "refused", reason: "lock" };
      }

      ctx.lock = acquired.lock;
    }

    const taken: HeldLock | null = ctx.lock;
    const openLog: { close: (() => void) | null } = { close: null };

    function* scanRest(): Generator<RunStep, ScanOutcome, unknown> {
      const commit = git.commit(RepositoryRoot.of(root));
      const modified =
        commit === null ? null : git.dirty(RepositoryRoot.of(root));
      const detected = phases.detectLanguages({
        root: RepositoryRoot.of(root),
        installed: discovery.installed,
        sink: ctx,
      });
      const runLog =
        detected.length > 0 || wantsConfig
          ? runLogs.open(
              RepositoryRoot.of(root),
              taken === null ? startedAt : taken.startedAt,
              request.by,
              Invocation.of(request.invocation),
              taken === null ? undefined : taken.runId,
            )
          : null;
      const recorder = new RunRecorderService(ctx, runLog);

      if (runLog !== null) {
        openLog.close = () =>
          ctx.stopped
            ? runLog.stop(recorder.recorded())
            : runLog.finish(recorder.recorded(), true);
      }

      const stoppedOutcome = (): ScanOutcome => {
        runLog?.stop(recorder.recorded());

        return { status: "stopped" };
      };

      const ticked = selected.map(({ name, command, manifest }) => ({
        name,
        command,
        ...(manifest === undefined ? {} : { manifest }),
      }));
      const describing: DescribingSettings | null =
        describeOn && located.describer !== null
          ? phases.describingSettings(located.describer, root)
          : null;

      const refuse = (gaps: Gap[]): ScanOutcome => {
        const reason = `preflight found ${gaps.length} ${gaps.length === 1 ? "gap" : "gaps"}`;

        ctx.emit({ type: "preflight", state: "gaps", gaps });

        if (describeOn) {
          recorder.skip("describe", reason);
        }

        if (sense !== null) {
          recorder.skip("sense", reason);
        }

        runLog?.finish(recorder.recorded(), true);

        recorder.summaryEvent(4, root, commit, modified);

        taken?.refused(
          gaps.map(({ id, line, needs }) => ({ id, line, needs })),
          recorder.ranSummary(commit),
        );

        return { status: "refused", reason: "preflight", gaps };
      };

      ctx.emit({ type: "preflight", state: "run" });

      const early = [
        ...phases.findCommitGaps({ commit, sensors: ticked }),
        ...phases.findDescriberGaps({
          root: RepositoryRoot.of(root),
          describe: describeOn,
          located,
          install,
        }),
        ...phases.findProgramGaps({ sensors: ticked, install }),
      ];

      if (early.length > 0) {
        return refuse(early);
      }

      const extracted = (yield {
        kind: "extract",
        invoke: () =>
          phases.extractScans({
            root: RepositoryRoot.of(root),
            force: request.mode === "full",
            commit,
            modified,
            detected,
            named,
            limits,
            sink: ctx,
            recorder,
          }),
      }) as ExtractOutcome;

      if (ctx.stopped || extracted.stopped) {
        return stoppedOutcome();
      }

      const { repository, missing } = extracted;
      const later = [
        ...phases.findLanguageGaps(detected),
        ...phases.findReadinessGaps({
          root: RepositoryRoot.of(root),
          commit,
          sensors: ticked,
          limits,
        }),
      ];

      if (later.length > 0) {
        return refuse(later);
      }

      ctx.emit({ type: "preflight", state: "ok" });
      taken?.running();

      let limited = false;

      if (phases.isDescriberRegistered(located) && describeOn) {
        const described = (yield {
          kind: "describe",
          invoke: () =>
            phases.describeFiles({
              root: RepositoryRoot.of(root),
              repository,
              missing,
              located,
              settings: describing as DescribingSettings,
              selection: request.describe === "all" ? "all" : "stale",
              within: request.modules?.names,
              confirmAbove: request.confirmAbove,
              lock: taken,
              sink: ctx,
              recorder,
            }),
        }) as DescribeOutcome;

        if (ctx.stopped || described.halted) {
          return stoppedOutcome();
        }

        if (described.failed) {
          recorder.failed = true;
        }

        limited = described.limited;
      }

      if (sense !== null) {
        yield {
          kind: "sense",
          invoke: () =>
            phases.runSensors({
              root: RepositoryRoot.of(root),
              selected,
              scope: request.modules,
              commit,
              runScope: { kind: "working-tree" },
              modified,
              repository,
              limits,
              sink: ctx,
              recorder,
            }),
        };

        if (ctx.stopped) {
          return stoppedOutcome();
        }
      }

      if (limited) {
        runLog?.stop(recorder.recorded());
      } else {
        runLog?.finish(recorder.recorded(), false);
      }

      const exit = recorder.failed ? 1 : 0;
      const firstFailed = recorder.firstFailed();

      recorder.summaryEvent(exit, root, commit, modified);

      taken?.end(
        exit,
        exit === 0
          ? null
          : EntryOutcome.failureOf(
              firstFailed,
              recorder.firstFailedIsExtract(),
              exit,
            ),
        recorder.ranSummary(commit),
      );

      return exit === 0
        ? { status: "finished" }
        : { status: "failed", reason: "phases" };
    }

    try {
      return yield* scanRest();
    } catch (error) {
      taken?.crashed(error);

      try {
        openLog.close?.();
      } catch {
        throw error;
      }

      throw error;
    } finally {
      taken?.release();
    }
  }
}
