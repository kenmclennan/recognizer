import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import {
  CheckSensorsUseCase,
  ClearSensorResultsUseCase,
  CommitId,
  createScan,
  DiscoverPluginsUseCase,
  type FindingsRepository,
  type Git,
  GitRef,
  type HistoricalPorts,
  LimiterService,
  ListRenamesSinceUseCase,
  MemoisedComparisonsService,
  type PendingStart,
  type PlanRequest,
  PlanWorkUseCase,
  type PublishedLanguages,
  PublishedPrinciples,
  ReadChangeRangeUseCase,
  ReadDescriptionLinesUseCase,
  ReadRangeMembersUseCase,
  type ReadResultsAnswerPorts,
  ReadResultsAnswerUseCase,
  ReadViewAuthorUseCase,
  type Repository,
  RepositoryRoot,
  type RunningScan,
  type Scan,
  type ScanCacheRepository,
  type ScanChangesPoll,
  type ScanDocumentRepository,
  ScanFailure,
  ScanRequests,
  ScanRun,
  type ScanTicks,
  type ScopeFiles,
  type ScopeStaging,
  type Scratch,
  SelectSensorsToCheckUseCase,
  SetupRunId,
  type SetupSurveyRepository,
  type StopOwner,
  type StructureRepository,
  TestsDigest,
  ViewRange,
} from "@recognizer/core";
import { ActiveRunAdapter } from "../adapters/filesystem/active-run-adapter.js";
import { BaselineAdapter } from "../adapters/filesystem/baseline-adapter.js";
import { ResponsibilitiesAdapter } from "../adapters/filesystem/responsibilities-adapter.js";
import { ScanLockAdapter } from "../adapters/filesystem/scan-lock-adapter.js";
import {
  parseViewFile,
  serialiseView,
  validateView,
} from "../adapters/filesystem/view-translator.js";
import { ClockAdapter } from "../adapters/system/clock-adapter.js";
import { DigestAdapter } from "../adapters/system/digest-adapter.js";
import type { Io } from "../cli.js";
import { CompositionRoot } from "../composition-root.js";
import { DescribingContainer } from "../describing-container.js";
import { errorText } from "../errors.js";
import { manifestPorts } from "../manifest-ports.js";
import { pluginPorts } from "../plugins-container.js";
import {
  installedLanguages,
  readableInstalledLanguages,
} from "../published-languages.js";
import { scanPorts } from "../scan-container.js";
import { liveScopes, processScope, StopScope } from "../stop-scope.js";
import {
  recentFoldersReply,
  recentViewsReadReply,
  recentViewsRecordReply,
  ticksReadReply,
  ticksWriteReply,
} from "./app-state-ops.js";
import { configKeys, configWrite } from "./config-run.js";
import { estimateRequestOf, readEstimate } from "./estimate-ops.js";
import type { HistoryCalls } from "./history-channel.js";
import { readInputs, readPolicy } from "./inputs-ops.js";
import { classifyOpenedOp, viewMembers } from "./marks-ops.js";
import { quiet } from "./quiet.js";
import { RepositoryChannel } from "./repository-channel.js";
import { readResponsibilitiesOp } from "./responsibilities-ops.js";
import { settingsReadReply, settingsWriteReply } from "./settings-ops.js";
import { settingsPanesReply } from "./settings-panes.js";
import {
  parseSetup,
  runSetupAction,
  SetupPreviewCall,
  type SetupStopControl,
  stopControl,
} from "./setup-run.js";
import { parseStart, withFiles } from "./start-request.js";
import { StopBackstops } from "./stop-backstops.js";
import {
  SIGNAL_BACKSTOP_MS,
  type Signals,
  stopMarkerProcess,
} from "./stop-by-repository.js";
import { changeTicks } from "./ticks-ops.js";
import { viewDrawn, viewStalenessOp } from "./view-change-ops.js";
import {
  DEFAULT_POLLS,
  newWatchState,
  type Polls,
  pollInterval,
  watchTick,
} from "./watch.js";
import {
  ArgsError,
  knownHashes,
  optionalText,
  type Request,
  text,
  textList,
  wireOutcome,
} from "./wire.js";

const STALE_SCRATCH_MS = 60 * 60 * 1000;
const MAX_HISTORICAL_SCANS = 4;

export interface ServiceOptions {
  write(message: unknown): void;
  signals: Signals;
  backstopMs?: number;
  base: () => Io;
  scoped: (scope: StopScope) => Io;
  polls?: Polls;
  history: HistoryCalls;
  adapters: (io: Io) => ServiceAdapters;
}

export interface ServiceAdapters {
  git: Git;
  scratch: Scratch;
  cache: ScanCacheRepository;
  documents: ScanDocumentRepository;
  staging: ScopeStaging;
  surveys: SetupSurveyRepository;
}

interface Started {
  repository: string;
  scope: StopScope;
  running: RunningScan;
}

export class Service {
  private readonly started = new Map<string, Started>();
  private readonly watches = new Map<string, () => void>();
  private readonly setups = new Map<string, SetupStopControl>();
  private readonly surveys: SetupSurveyRepository;
  private readonly signals: Signals;
  private readonly backstopMs: number;
  private readonly shared: Io;
  private readonly polls: Polls;
  private readonly cache: ScanCacheRepository;
  private readonly documents: ScanDocumentRepository;
  private readonly staging: ScopeStaging;
  private readonly planner: Scan;
  private readonly historical: HistoricalPorts;
  private history(op: string, args: Record<string, unknown>): Promise<unknown> {
    return this.options.history.call(op, args);
  }

  private readonly backstops = new StopBackstops();
  private readonly digest = new DigestAdapter();
  private readonly repositories: RepositoryChannel;
  private readonly findings: FindingsRepository;
  private readonly structure: StructureRepository;
  private readonly results: ReadResultsAnswerPorts;
  private counter = 0;

  constructor(private readonly options: ServiceOptions) {
    this.signals = options.signals;
    this.backstopMs = options.backstopMs ?? SIGNAL_BACKSTOP_MS;
    this.shared = quiet(options.base());
    this.polls = options.polls ?? DEFAULT_POLLS;
    const ports = scanPorts(this.shared, "all");

    this.planner = createScan({
      ...ports,
      liveRows: {
        facts: (root) => this.repositories.peek(resolve(root.value)),
      },
    });
    this.findings = ports.findings;
    this.structure = ports.structure;
    this.results = {
      findings: ports.findings,
      runLog: ports.runLog,
      baselines: new BaselineAdapter(this.shared),
      catalog: ports.catalog,
    };
    const adapters = options.adapters(this.shared);
    const git = adapters.git;
    this.cache = adapters.cache;
    this.documents = adapters.documents;
    this.staging = adapters.staging;
    this.surveys = adapters.surveys;
    const limiter = new LimiterService(
      Math.max(1, Math.min(MAX_HISTORICAL_SCANS, availableParallelism())),
    );

    this.repositories = new RepositoryChannel(
      () => {
        const responsibilities = new ResponsibilitiesAdapter(this.shared);

        return {
          active: new ActiveRunAdapter(this.shared),
          runLog: ports.runLog,
          config: ports.config,
          catalog: ports.catalog,
          findings: ports.findings,
          structure: ports.structure,
          policy: ports.policy,
          baseline: new BaselineAdapter(this.shared),
          responsibilities,
          descriptions: new ReadDescriptionLinesUseCase({
            structure: ports.structure,
            describer: ports.describer,
            responsibilities,
            config: ports.config,
          }),
          currentTests: {
            digest: (root) =>
              this.currentTestsDigest(
                root,
                readableInstalledLanguages(this.shared),
              ),
          },
          clock: new ClockAdapter(this.shared),
        };
      },
      (message) => this.write(message),
      () => this.nextId("r"),
      { git, limiter, stamp: (path) => this.shared.stamp(path) },
      this.shared,
      this.polls,
      (repository) =>
        this.history("changes.poll", {
          repository,
        }) as Promise<ScanChangesPoll>,
      (repository) =>
        this.history("changes.seed", { repository }) as Promise<boolean>,
    );

    const scratch = adapters.scratch;
    const clock = new ClockAdapter(this.shared);

    this.historical = {
      git,
      scans: new CompositionRoot().historicalScans({
        git,
        scratch,
        scan: this.planner,
        cache: this.cache,
        limiter,
      }),
      comparisons: new MemoisedComparisonsService(clock),
    };
    scratch.sweepStale(STALE_SCRATCH_MS);
  }

  private scopedIo(scope: StopScope): Io {
    return this.options.scoped(scope);
  }

  private write(message: unknown): void {
    this.options.write(message);
  }

  private nextId(prefix: string): string {
    this.counter += 1;

    return `${prefix}${this.counter}`;
  }

  handle(request: Request): void {
    void this.dispatch(request).catch((error: unknown) => {
      this.write({ id: request.id, error: errorText(error) });
    });
  }

  private async dispatch(request: Request): Promise<void> {
    const { id, args } = request;
    const reply = (ok: unknown) => this.write({ id, ok });

    switch (request.op) {
      case "scan.start":
        this.start(id, args);

        return;
      case "setup.start":
        this.setupStart(id, args);

        return;
      case "setup.stop": {
        const setup = text(args, "setup");
        const held = this.setups.get(setup);

        if (held === undefined) {
          throw new Error(`no setup ${setup} is running`);
        }

        held.request();
        reply(null);

        return;
      }
      case "setup.preview":
        reply(new SetupPreviewCall(this.surveys).reply(args));

        return;
      case "settings.read":
        reply(settingsReadReply(this.shared, args));

        return;
      case "settings.write":
        reply(settingsWriteReply(this.shared, args));

        return;
      case "recent.folders.read":
        reply(recentFoldersReply(this.shared, "read", args));

        return;
      case "recent.folders.record":
        reply(recentFoldersReply(this.shared, "record", args));

        return;
      case "recent.folders.forget":
        reply(recentFoldersReply(this.shared, "forget", args));

        return;
      case "recent.folders.clear":
        reply(recentFoldersReply(this.shared, "clear", args));

        return;
      case "recent.views.read":
        reply(recentViewsReadReply(this.shared, args));

        return;
      case "recent.views.record":
        reply(recentViewsRecordReply(this.shared, args));

        return;
      case "ticks.read":
        reply(ticksReadReply(this.shared, args));

        return;
      case "ticks.write":
        reply(ticksWriteReply(this.shared, args));

        return;
      case "config.keys":
        reply(configKeys(this.shared));

        return;
      case "settings.panes":
        reply(settingsPanesReply(this.shared));

        return;
      case "config.write":
        reply(configWrite(this.shared, args));

        return;
      case "scan.stop":
        reply(this.stop(args));

        return;
      case "scan.status":
        reply(this.status(args));

        return;
      case "scan.watch":
        reply(this.watch(args));

        return;
      case "scan.unwatch": {
        const watch = text(args, "watch");

        this.watches.get(watch)?.();
        this.watches.delete(watch);
        reply(null);

        return;
      }
      case "repository.watch":
        reply(this.repositories.watch(resolve(text(args, "repository"))));

        return;
      case "repository.unwatch":
        this.repositories.unwatch(text(args, "watch"));
        reply(null);

        return;
      case "repository.state":
        reply(this.repositories.state(resolve(text(args, "repository"))));

        return;
      case "repository.reread":
        this.repositories.reread(resolve(text(args, "repository")));
        reply(null);

        return;
      case "structure.read": {
        const repository = resolve(text(args, "repository"));

        reply(
          this.documents.structure(
            this.cache.read(RepositoryRoot.of(repository)),
          ),
        );

        return;
      }
      case "results.read": {
        const repository = resolve(text(args, "repository"));
        const sensors = new DiscoverPluginsUseCase(
          manifestPorts(this.shared),
        ).discover(["sensor"]).plugins;

        reply(
          new ReadResultsAnswerUseCase(this.results).answer({
            root: RepositoryRoot.of(repository),
            state: this.repositories.state(repository),
            structure: this.structureOf(repository),
            tests: this.requestedTests(args),
            policy: readPolicy(this.shared, repository),
            narrowedByPolicy: sensors
              .filter((sensor) => sensor.narrowsByPolicy())
              .map((sensor) => sensor.name),
            published: PublishedPrinciples.of(sensors).merged(),
          }),
        );

        return;
      }
      case "responsibilities.read":
        reply(
          readResponsibilitiesOp(
            this.shared,
            resolve(text(args, "repository")),
            textList(args, "modules") ?? [],
          ),
        );

        return;
      case "inputs.read":
        reply(readInputs(this.shared, resolve(text(args, "repository"))));

        return;
      case "results.clear":
        new ClearSensorResultsUseCase(this.findings).clear(
          RepositoryRoot.of(resolve(text(args, "repository"))),
          text(args, "plugin"),
        );
        this.repositories.state(resolve(text(args, "repository")));
        reply(null);

        return;
      case "scan.plan":
        reply(await this.planner.plan(this.planRequest(args)));

        return;
      case "scan.estimate":
        reply(
          readEstimate(
            this.shared,
            resolve(text(args, "repository")),
            estimateRequestOf(args),
          ),
        );

        return;
      case "scan.ticks":
        reply(changeTicks(args));

        return;
      case "confirm.answer":
        this.answer(args);
        reply(null);

        return;
      case "sensor.work":
        reply(this.work(args));

        return;
      case "tests.hash":
        reply(this.testsHash(args));

        return;
      case "describer.read":
        reply(
          new DescribingContainer(this.shared).readDescriber(
            RepositoryRoot.of(resolve(text(args, "repository"))),
          ),
        );

        return;
      case "view.parse": {
        const parsed = parseViewFile(text(args, "text"));

        reply(
          parsed.ok
            ? { ok: true, view: { ...parsed.view }, warnings: parsed.warnings }
            : { ok: false, reason: parsed.reason },
        );

        return;
      }
      case "view.list": {
        const root = RepositoryRoot.of(resolve(text(args, "repository")));

        reply(
          new CompositionRoot()
            .visualisation(this.shared)
            .listViewFiles({ root }),
        );

        return;
      }
      case "view.save": {
        const view = validateView(args.view);
        const root = RepositoryRoot.of(resolve(text(args, "repository")));

        new CompositionRoot().visualisation(this.shared).saveView({
          root,
          name: text(args, "name"),
          view,
        });
        reply({ text: serialiseView(view) });

        return;
      }
      case "view.rename": {
        const root = RepositoryRoot.of(resolve(text(args, "repository")));

        new CompositionRoot().visualisation(this.shared).renameView({
          root,
          from: text(args, "from"),
          to: text(args, "to"),
        });
        reply(null);

        return;
      }
      case "view.remove": {
        const root = RepositoryRoot.of(resolve(text(args, "repository")));

        new CompositionRoot().visualisation(this.shared).removeView({
          root,
          name: text(args, "name"),
        });
        reply(null);

        return;
      }
      case "view.lookup": {
        const root = RepositoryRoot.of(resolve(text(args, "repository")));

        if (typeof args.name !== "string") {
          throw new ArgsError(["name must be a string"]);
        }

        reply(
          new CompositionRoot().visualisation(this.shared).lookUpView({
            root,
            name: args.name,
          }),
        );

        return;
      }
      case "view.range": {
        const range = ViewRange.between(
          GitRef.parse(text(args, "base")),
          GitRef.parse(text(args, "head")),
        );

        reply(
          range === null
            ? null
            : new ReadChangeRangeUseCase(this.historical.git).execute(
                RepositoryRoot.of(resolve(text(args, "repository"))),
                range,
              ),
        );

        return;
      }
      case "view.renames": {
        const commit = CommitId.parse(text(args, "commit"));

        reply(
          commit === null
            ? []
            : new ListRenamesSinceUseCase(this.historical.git).execute(
                RepositoryRoot.of(resolve(text(args, "repository"))),
                commit,
              ),
        );

        return;
      }
      case "view.author":
        reply(
          new ReadViewAuthorUseCase(this.historical.git).execute(
            RepositoryRoot.of(resolve(text(args, "repository"))),
          ),
        );

        return;
      case "view.members": {
        const repository = resolve(text(args, "repository"));
        const base = text(args, "base");
        const head = text(args, "head");
        const range = ViewRange.between(GitRef.parse(base), GitRef.parse(head));
        const members = this.documents.typedHistorical(
          range === null
            ? ScanFailure.notACommit(ViewRange.isValidRef(base) ? head : base)
            : await new ReadRangeMembersUseCase(this.historical).execute(
                RepositoryRoot.of(repository),
                range,
              ),
        );

        reply(
          members.ok
            ? {
                ...members,
                ...(await viewMembers(
                  this.documents,
                  this.historical,
                  repository,
                  text(args, "base"),
                  text(args, "head"),
                  this.structureOf(repository),
                )),
              }
            : members,
        );

        return;
      }
      case "view.staleness": {
        const repository = resolve(text(args, "repository"));

        reply(
          await viewStalenessOp(
            this.documents,
            this.historical,
            repository,
            { text: text(args, "text"), renames: args.renames },
            this.structureOf(repository),
          ),
        );

        return;
      }
      case "view.drawn": {
        const repository = resolve(text(args, "repository"));

        reply(
          await viewDrawn(
            this.documents,
            this.historical,
            repository,
            text(args, "base"),
            text(args, "head"),
            this.structureOf(repository),
          ),
        );

        return;
      }
      case "view.classify":
        reply(classifyOpenedOp(args));

        return;
      case "history.list":
      case "history.branches":
      case "history.facts":
      case "history.detail":
      case "history.pulls":
      case "changes.take":
      case "git.begin":
      case "git.poll":
      case "git.end":
      case "changes.worktree":
        reply(await this.history(request.op, args));

        return;
      case "changes.clear": {
        const cleared = await this.history(request.op, args);

        this.repositories.scanOriginCleared();
        reply(cleared);

        return;
      }
      case "changes.adopt": {
        const adopted = await this.history(request.op, args);

        this.repositories.scanAdopted(resolve(text(args, "repository")));
        reply(adopted);

        return;
      }
    }
  }

  private status(args: Record<string, unknown>): unknown {
    const repository = resolve(text(args, "repository"));
    const run = new ActiveRunAdapter(this.shared).current(repository);

    if (run === null || !ScanRun.of(run).isActive()) {
      return { running: false };
    }

    return {
      running: true,
      phase: run.phase,
      sensors: run.sensors,
      describe: run.describe,
      startedBy: run.started_by,
      refusal: new ScanLockAdapter(this.shared).refusal(repository, run),
    };
  }

  private planRequest(args: Record<string, unknown>): PlanRequest {
    const { mode, ticks } = args;

    if (mode !== "bring" && mode !== "rescan") {
      throw new ArgsError(["mode must be bring or rescan"]);
    }

    if (typeof ticks !== "object" || ticks === null || Array.isArray(ticks)) {
      throw new ArgsError(["ticks must be an object"]);
    }

    return {
      repository: text(args, "repository"),
      mode,
      ticks: ticks as ScanTicks,
      scope: textList(args, "scope") ?? null,
      changed: textList(args, "changed") ?? [],
      added: textList(args, "added") ?? [],
    };
  }

  private structureOf(repository: string): Repository {
    return this.structure.read(RepositoryRoot.of(repository));
  }

  private work(args: Record<string, unknown>): unknown {
    const repository = resolve(text(args, "repository"));
    const sensor = text(args, "sensor");

    const modules = textList(args, "modules");
    const suites = textList(args, "suites");

    const ports = pluginPorts(this.shared);

    return new PlanWorkUseCase({
      staging: this.staging,
      checks: {
        work: (root, name, options) =>
          new CheckSensorsUseCase(ports).check(
            root,
            new SelectSensorsToCheckUseCase(ports).select(root, name),
            options,
          )[0]?.work,
      },
    }).plannedWork(RepositoryRoot.of(repository), sensor, {
      ...(modules === undefined ? {} : { modules }),
      ...(suites === undefined ? {} : { suites }),
    });
  }

  private currentTestsDigest(
    root: RepositoryRoot,
    languages: PublishedLanguages,
  ): TestsDigest {
    const hashes = new CompositionRoot().testHashes(this.shared, languages);

    return hashes.published()
      ? TestsDigest.over(hashes.read(root, new Map()), this.digest)
      : TestsDigest.NONE;
  }

  private testsHash(args: Record<string, unknown>): string | null {
    const repository = resolve(text(args, "repository"));
    const digest = TestsDigest.over(
      new CompositionRoot()
        .testHashes(this.shared, installedLanguages(this.shared))
        .read(RepositoryRoot.of(repository), knownHashes(args, "known")),
      this.digest,
    );
    const unreadable = digest.unreadableReason();

    if (unreadable !== null) {
      throw new Error(unreadable);
    }

    return digest.value();
  }

  private requestedTests(args: Record<string, unknown>): TestsDigest {
    const unreadable = optionalText(args, "testsUnreadable");

    if (unreadable !== null) {
      return TestsDigest.unreadable(unreadable);
    }

    const tests = optionalText(args, "tests");

    return tests === null ? TestsDigest.NONE : TestsDigest.of(tests);
  }

  private answer(args: Record<string, unknown>): void {
    const repository = resolve(text(args, "repository"));

    if (typeof args.describe !== "boolean") {
      throw new ArgsError(["describe must be a boolean"]);
    }

    new ScanLockAdapter(this.shared).answer(repository, args.describe);
  }

  private watch(args: Record<string, unknown>): string {
    const repository = resolve(text(args, "repository"));
    const id = this.nextId("w");
    const state = newWatchState();
    let cancel: (() => void) | undefined;
    let ended = false;

    const tick = () => {
      if (ended) {
        return;
      }

      for (const item of watchTick(this.shared, repository, state)) {
        this.write({ stream: id, ...item });
      }

      cancel = this.shared.after(pollInterval(state, this.polls), tick);
    };

    this.watches.set(id, () => {
      ended = true;

      cancel?.();
    });
    this.shared.after(0, tick);

    return id;
  }

  private start(id: number, args: Record<string, unknown>): void {
    const start = parseStart(args);
    const scanId = this.nextId("s");
    const faults = [
      ...ScanRequests.of(start.request).faults(),
      ...(start.plannedFault === null ? [] : [start.plannedFault]),
    ];

    if (faults.length > 0) {
      this.write({ id, ok: scanId });
      this.write({
        stream: scanId,
        outcome: {
          status: "failed",
          reason: "invalid-request",
          messages: faults,
        },
      });

      return;
    }

    const scope = new StopScope(false, (ms, action) =>
      this.shared.after(ms, action),
    );
    let files: ScopeFiles | undefined;
    let running: RunningScan;

    liveScopes.add(scope);
    this.repositories.expectStart(start.repository, start.pending);
    this.write({ id, ok: scanId });

    try {
      const io = quiet(this.scopedIo(scope));

      files = this.staging.stage(
        RepositoryRoot.of(start.repository),
        "scan",
        start.modules,
        start.suites,
      );
      running = createScan(scanPorts(io, "all")).start(withFiles(start, files));
    } catch (error) {
      files?.remove();
      liveScopes.delete(scope);
      this.repositories.releaseStart(start.repository, start.pending);
      this.write({
        stream: scanId,
        outcome: wireOutcome({ status: "failed", reason: "crashed", error }),
      });

      return;
    }

    this.started.set(scanId, { repository: start.repository, scope, running });
    void this.pump(
      scanId,
      start.repository,
      start.pending,
      scope,
      running,
      files,
    );
  }

  private async pump(
    scanId: string,
    repository: string,
    pending: PendingStart,
    scope: StopScope,
    running: RunningScan,
    files: ScopeFiles,
  ): Promise<void> {
    try {
      for await (const event of running.events) {
        void event;
      }
    } catch {}

    const outcome = await running.outcome;

    files.remove();
    this.repositories.releaseStart(repository, pending);
    this.started.delete(scanId);
    liveScopes.delete(scope);
    this.write({ stream: scanId, outcome: wireOutcome(outcome) });
  }

  private setupStart(id: number, args: Record<string, unknown>): void {
    const request = parseSetup(args);
    const setupId = this.nextId("u");
    const scope = new StopScope(false, (ms, action) =>
      this.shared.after(ms, action),
    );
    const control = stopControl();

    liveScopes.add(scope);
    this.setups.set(setupId, control);
    this.write({ id, ok: setupId });

    void (async () => {
      const outcome = await runSetupAction(
        quiet(this.scopedIo(scope)),
        request,
        control,
        { run: SetupRunId.of(setupId), surveys: this.surveys },
        (line) => this.write({ stream: setupId, event: line }),
      );

      this.setups.delete(setupId);
      liveScopes.delete(scope);
      this.write({ stream: setupId, outcome });
    })();
  }

  private stop(args: Record<string, unknown>): null {
    if (typeof args.scan === "string") {
      const held = this.started.get(args.scan);

      if (held === undefined) {
        throw new Error(`no scan ${args.scan} is running`);
      }

      void held.running.stop();

      return null;
    }

    const repository = resolve(text(args, "repository"));
    const owner: StopOwner = args.owner === "app" ? "app" : "any";
    const own = [...this.started.values()].find(
      (one) => one.repository === repository,
    );

    if (own !== undefined) {
      void own.running.stop();

      return null;
    }

    stopMarkerProcess(
      this.shared,
      repository,
      owner,
      this.signals,
      this.backstopMs,
      this.backstops,
    );

    return null;
  }

  backstopsSettled(): Promise<void> {
    let cancel: (() => void) | undefined;
    const bound = new Promise<void>((resolve) => {
      cancel = this.shared.after(
        this.backstopMs + ScanRun.ACTIVE_POLL_MS,
        resolve,
      );
    });

    return Promise.race([this.backstops.settled(), bound]).finally(() => {
      cancel?.();
    });
  }

  stopAll(exit: number): Promise<void> {
    void this.options.history.close();

    for (const end of this.watches.values()) {
      end();
    }

    this.watches.clear();
    this.repositories.closeAll();

    return Promise.all([
      processScope.stop(exit),
      ...[...liveScopes].map((scope) => scope.stop(exit)),
    ]).then(() => undefined);
  }
}
