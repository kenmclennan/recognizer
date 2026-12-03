import { DescribeSelection } from "../../../domain/describing/describe-selection.value-object.js";
import type {
  DescribeFilesInput,
  DescribeOutcome,
} from "../../../domain/describing/describer.port.js";
import type { DescribingSettings } from "../../../domain/describing/describing-settings.value-object.js";
import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import { SpendLimit } from "../../../domain/describing/spend-limit.value-object.js";
import { EntryOutcome } from "../../../domain/run/entry-outcome.value-object.js";
import { Invocation } from "../../../domain/run/invocation.value-object.js";
import type { ScanOutcome } from "../../../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../../../domain/run/scan-request.value-object.js";
import {
  InvalidRequest,
  ScanRequests,
} from "../../../domain/run/scan-request.value-object.js";
import type { ExtractResult } from "../../../domain/scanning/scanners.port.js";
import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import { InstallLines } from "../../../domain/sensing/install-lines.value-object.js";
import type { PlannedSensor } from "../../../domain/sensing/sensor-planner.domain-service.js";
import { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { HeldLock } from "../../../domain/shared/scan-lock.port.js";
import type { FlowContextService } from "../services/flow-context.service.js";
import type { RunRecorderService } from "../services/run-recorder.service.js";
import type {
  RunPhases,
  RunPorts,
  RunRecorders,
  RunScan,
  RunStep,
} from "./run-scan.port.js";

export class RunScanUseCase implements RunScan {
  constructor(
    private readonly ports: RunPorts,
    private readonly phases: RunPhases,
    private readonly recorders: RunRecorders,
  ) {}

  *flow(
    request: ScanRequest,
    ctx: FlowContextService,
  ): Generator<RunStep, ScanOutcome, unknown> {
    const { ports, phases, recorders } = this;
    const describeInScan = this.describeInScan.bind(this);
    const { git, structure, lock, runLog: runLogs, clock } = ports;
    const root = RepositoryRoot.of(request.repository);
    const sense = request.sensors;
    const describeOn = request.describe !== false;
    const senseNames = Array.isArray(sense) ? sense.map((one) => one.name) : [];
    const wantsConfig = describeOn || sense !== null;
    const startedAt = clock.now();
    const discovery = phases.discoverScanners();
    const limits = ports.process.limits(root);
    let named: Record<string, string> = {};
    let install: Record<string, string> = {};
    let located: LocatedDescriber = { describer: null };
    let selected: readonly PlannedSensor[] = [];
    let chosen: Record<string, string[]> = {};
    let folderKnown = false;

    try {
      if (!structure.exists(root.value)) {
        throw new InvalidRequest([
          `repository is not a directory: ${root.value}`,
        ]);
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
        root: root,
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
          const acquired = lock.acquire(root, {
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
      const acquired = lock.acquire(root, {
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
      const commit = git.commit(root);
      const modified = commit === null ? null : git.dirty(root);
      const head = commit === null ? null : CommitId.parse(commit);
      const detected = phases.detectLanguages({
        root,
        scanners: discovery.scanners,
        sink: ctx,
      });

      taken?.detected(detected);

      const runLog =
        detected.length > 0 || wantsConfig
          ? runLogs.open(
              root,
              taken === null ? startedAt : taken.startedAt,
              request.by,
              Invocation.of(request.invocation),
              taken === null ? undefined : taken.runId,
            )
          : null;
      const recorder = recorders.recorder(ctx, runLog);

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

        recorder.summaryEvent(4, root, head, modified);

        taken?.refused(
          gaps.map(({ id, line, needs }) => ({ id, line, needs })),
          recorder.ranSummary(head),
        );

        return { status: "refused", reason: "preflight", gaps };
      };

      ctx.emit({ type: "preflight", state: "run" });

      const early = [
        ...phases.findCommitGaps({ commit, sensors: ticked }),
        ...phases.findDescriberGaps({
          root: root,
          describe: describeOn,
          located,
          install,
        }),
        ...phases.findProgramGaps({ sensors: ticked, install }),
      ];

      if (early.length > 0) {
        return refuse(early);
      }

      const extraction = phases.extractScans({
        root: root,
        force: request.mode === "full",
        commit,
        modified,
        detected,
        scanners: discovery.scanners,
        named,
        limits,
        sink: ctx,
        recorder,
      });
      let extracting = extraction.next();

      while (!extracting.done) {
        const call = extracting.value;
        const scanned = (yield {
          kind: "extract",
          invoke: () => phases.runScanner(call),
        }) as ExtractResult;

        extracting = extraction.next(scanned);
      }

      const extracted = extracting.value;

      if (ctx.stopped || extracted.stopped) {
        return stoppedOutcome();
      }

      if ("refused" in extracted) {
        return refuse([...extracted.refused]);
      }

      const { repository, missing } = extracted;
      const later = [
        ...phases.findLanguageGaps(detected),
        ...phases.findReadinessGaps({
          root: root,
          commit,
          sensors: ticked,
          limits,
          languages: phases.chooseCheckLanguages(root, detected),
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
            describeInScan(
              {
                root: root,
                repository,
                describer: located.describer as NonNullable<
                  LocatedDescriber["describer"]
                >,
                values: (describing as DescribingSettings).values,
                concurrentRuns: (describing as DescribingSettings)
                  .concurrentRuns,
                prices: (describing as DescribingSettings).prices,
                selection:
                  request.describe === "all"
                    ? DescribeSelection.all(request.modules?.names)
                    : DescribeSelection.stale(request.modules?.names),
                spendLimit: SpendLimit.of(request.confirmAbove),
                lock: taken,
                record: null,
              },
              missing,
              ctx,
              recorder,
            ),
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
              root: root,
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

      recorder.summaryEvent(exit, root, head, modified);

      taken?.end(
        exit,
        exit === 0
          ? null
          : EntryOutcome.failureOf(
              firstFailed,
              recorder.firstFailedIsExtract(),
              exit,
            ),
        recorder.ranSummary(head),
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

  private async describeInScan(
    input: Omit<DescribeFilesInput, "watcher">,
    missing: readonly string[],
    ctx: FlowContextService,
    recorder: RunRecorderService,
  ): Promise<DescribeOutcome> {
    const { clock } = this.ports;
    const phase = recorder.start("describe");
    const from = [clock.awake()];

    for (const language of missing) {
      ctx.say("stderr", `skipped: no scan for ${language}\n`);
      recorder.skip("describe", `no scan for ${language}`);
    }

    const result = await this.phases.describeFiles({
      ...input,
      watcher: {
        projected: (projection) => {
          ctx.emit({ type: "projection", projection });
        },
        asking: async (projection) => {
          ctx.emit({ type: "confirmation-asked", projection });

          await ctx.flush();
        },
        answered: (describe) => {
          if (input.lock !== null) {
            ctx.emit({ type: "confirmation-answered", describe });
          }

          from.push(clock.awake());
        },
        started: (total) => {
          ctx.emit({ type: "phase", phase: "describe", detail: { total } });
        },
        entry: (entry) => {
          recorder.entry(phase, entry);
        },
        event: (name, data) => {
          ctx.emit({ type: "plugin", phase: "describe", name, data });
        },
        say: ctx.say,
      },
    });

    if (ctx.stopped) {
      return { halted: true };
    }

    recorder.timed(phase, clock.awake() - (from[from.length - 1] as number));

    const stop = result.stopped;

    if (stop !== null) {
      ctx.emit({ type: "describing-stopped", stop });
    }

    ctx.emit({ type: "describing-finished", result });

    return {
      halted: false,
      failed: stop !== null,
      limited: stop?.cause === "limit",
    };
  }
}
