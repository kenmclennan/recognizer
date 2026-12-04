import { resolve } from "node:path";
import {
  AddToViewUseCase,
  AskCallersUseCase,
  AskPathUseCase,
  AskUsedByUseCase,
  AskUsesUseCase,
  ChangeViewUseCase,
  CheckViewsUseCase,
  type ChooseCheckLanguages,
  type ChooseCheckLanguagesPorts,
  ChooseCheckLanguagesUseCase,
  CreateViewUseCase,
  DiffViewUseCase,
  type DiscoverScanners,
  DiscoverScannersUseCase,
  FocusViewUseCase,
  FoldViewUseCase,
  type Git,
  type HistoricalScan,
  type HistoricalScanRepository,
  type LimiterService,
  ListViewFilesUseCase,
  ListViewsUseCase,
  LookUpViewUseCase,
  NoteViewUseCase,
  type PolicyDocuments,
  type PreviewSetup,
  PreviewSetupUseCase,
  type PublishedLanguages,
  type ReadSensorResults,
  ReadSensorResultsUseCase,
  ReadTestReportsUseCase,
  RemoveFromViewUseCase,
  RemoveViewUseCase,
  RenameViewUseCase,
  ReorderViewNotesUseCase,
  type RepositoryRoot,
  RuleViewUseCase,
  type RunLog,
  type RunPhases,
  type RunPorts,
  RunRecorderService,
  type RunRecorders,
  type RunScan,
  RunScanUseCase,
  SaveViewUseCase,
  type Scan,
  type ScanCacheRepository,
  type ScanRoots,
  type ScanSink,
  type ScanWindowRepository,
  type Scratch,
  type SensorCatalog,
  type SensorFindingsFiles,
  type SetupSurveyRepository,
  SetViewUseCase,
  ShowViewUseCase,
  type TestHashes,
  type VisualisationPorts,
  visualisationFresh,
  type WindowId,
  type WorkTree,
} from "@recognizer/core";
import { ConfigAdapter } from "./adapters/filesystem/config-adapter.js";
import { PolicyDocumentsAdapter } from "./adapters/filesystem/filesystem-policy-documents-adapter.js";
import {
  SensorFindingsFilesAdapter,
  type SensorFindingsFilesPorts,
} from "./adapters/filesystem/filesystem-sensor-findings-files-adapter.js";
import { TestHashesAdapter } from "./adapters/filesystem/filesystem-test-hashes-adapter.js";
import { RepositoryFilesAdapter } from "./adapters/filesystem/repository-files-adapter.js";
import { ScanCacheAdapter } from "./adapters/filesystem/scan-cache-adapter.js";
import { ScanDocumentsAdapter } from "./adapters/filesystem/scan-documents-adapter.js";
import { ScanLockAdapter } from "./adapters/filesystem/scan-lock-adapter.js";
import { SourceFilesAdapter } from "./adapters/filesystem/source-files-adapter.js";
import { ViewAdapter } from "./adapters/filesystem/view-adapter.js";
import { WorkTreeAdapter } from "./adapters/filesystem/work-tree-adapter.js";
import { ChangesAdapter } from "./adapters/git/changes-adapter.js";
import { GitAdapter } from "./adapters/git/git-adapter.js";
import { GitHistoricalScanAdapter } from "./adapters/git/git-historical-scan-adapter.js";
import { MemoryScanWindowsAdapter } from "./adapters/memory/memory-scan-windows-adapter.js";
import { MemorySetupSurveysAdapter } from "./adapters/memory/memory-setup-surveys-adapter.js";
import { InstalledScannerManifests } from "./adapters/plugins/installed-scanners.js";
import { SyncScannersAdapter } from "./adapters/plugins/scanners-adapter.js";
import { ScopeStagingAdapter } from "./adapters/plugins/scope-staging-adapter.js";
import { TestReportsAdapter } from "./adapters/plugins/test-reports-adapter.js";
import { ScratchAdapter } from "./adapters/system/scratch-adapter.js";
import { WindowsAdapter } from "./adapters/system/windows-adapter.js";
import type { Io } from "./cli.js";
import { asInputError, asRefusal } from "./errors.js";
import { FreshPortsWiring } from "./fresh-ports.js";
import { requestFrom } from "./scan-main.js";
import type { ServiceAdapters } from "./serve/service.js";

export interface ScanWindowAdapters {
  readonly windows: ScanWindowRepository<WindowId>;
  readonly baselines: ScanWindowRepository<RepositoryRoot>;
}

export interface HistoryAdapters extends ScanWindowAdapters {
  readonly cache: ScanCacheRepository;
  readonly workTree: WorkTree;
}

type Guarded<U extends { execute(request: never): unknown }> = (
  request: Parameters<U["execute"]>[0],
) => ReturnType<U["execute"]>;

export class VisualisationUseCases {
  readonly addToView: Guarded<AddToViewUseCase>;
  readonly askCallers: Guarded<AskCallersUseCase>;
  readonly askPath: Guarded<AskPathUseCase>;
  readonly askUsedBy: Guarded<AskUsedByUseCase>;
  readonly askUses: Guarded<AskUsesUseCase>;
  readonly changeView: Guarded<ChangeViewUseCase>;
  readonly checkViews: Guarded<CheckViewsUseCase>;
  readonly createView: Guarded<CreateViewUseCase>;
  readonly diffView: Guarded<DiffViewUseCase>;
  readonly focusView: Guarded<FocusViewUseCase>;
  readonly foldView: Guarded<FoldViewUseCase>;
  readonly listViewFiles: Guarded<ListViewFilesUseCase>;
  readonly listViews: Guarded<ListViewsUseCase>;
  readonly lookUpView: Guarded<LookUpViewUseCase>;
  readonly noteView: Guarded<NoteViewUseCase>;
  readonly removeFromView: Guarded<RemoveFromViewUseCase>;
  readonly removeView: Guarded<RemoveViewUseCase>;
  readonly renameView: Guarded<RenameViewUseCase>;
  readonly reorderViewNotes: Guarded<ReorderViewNotesUseCase>;
  readonly ruleView: Guarded<RuleViewUseCase>;
  readonly saveView: Guarded<SaveViewUseCase>;
  readonly setView: Guarded<SetViewUseCase>;
  readonly showView: Guarded<ShowViewUseCase>;

  constructor(ports: VisualisationPorts) {
    this.addToView = this.guarded(new AddToViewUseCase(ports));
    this.askCallers = this.guarded(new AskCallersUseCase(ports));
    this.askPath = this.guarded(new AskPathUseCase(ports));
    this.askUsedBy = this.guarded(new AskUsedByUseCase(ports));
    this.askUses = this.guarded(new AskUsesUseCase(ports));
    this.changeView = this.guarded(new ChangeViewUseCase(ports));
    this.checkViews = this.guarded(new CheckViewsUseCase(ports));
    this.createView = this.guarded(new CreateViewUseCase(ports));
    this.diffView = this.guarded(new DiffViewUseCase(ports));
    this.focusView = this.guarded(new FocusViewUseCase(ports));
    this.foldView = this.guarded(new FoldViewUseCase(ports));
    this.listViewFiles = this.guarded(new ListViewFilesUseCase(ports));
    this.listViews = this.guarded(new ListViewsUseCase(ports));
    this.lookUpView = this.guarded(new LookUpViewUseCase(ports));
    this.noteView = this.guarded(new NoteViewUseCase(ports));
    this.removeFromView = this.guarded(new RemoveFromViewUseCase(ports));
    this.removeView = this.guarded(new RemoveViewUseCase(ports));
    this.renameView = this.guarded(new RenameViewUseCase(ports));
    this.reorderViewNotes = this.guarded(new ReorderViewNotesUseCase(ports));
    this.ruleView = this.guarded(new RuleViewUseCase(ports));
    this.saveView = this.guarded(new SaveViewUseCase(ports));
    this.setView = this.guarded(new SetViewUseCase(ports));
    this.showView = this.guarded(new ShowViewUseCase(ports));
  }

  private guarded<A, R>(useCase: {
    execute(request: A): R;
  }): (request: A) => R {
    return (request) =>
      asRefusal(() => asInputError(() => useCase.execute(request)));
  }
}

export class CompositionRoot implements ScanRoots, RunRecorders {
  historicalScans(ports: {
    readonly git: Pick<Git, "archive">;
    readonly scratch: Scratch;
    readonly scan: Pick<Scan, "start">;
    readonly cache: ScanCacheRepository;
    readonly limiter: LimiterService;
  }): HistoricalScanRepository {
    return new GitHistoricalScanAdapter(
      ports.git,
      ports.scratch,
      this.historicalScan(ports.scan),
      ports.cache,
      ports.limiter,
    );
  }

  private historicalScan(scan: Pick<Scan, "start">): HistoricalScan {
    return {
      start: (request) =>
        scan.start({ ...request, repository: request.repository.value }),
    };
  }

  historyReads(): HistoryAdapters {
    return {
      cache: new ScanCacheAdapter(),
      workTree: new WorkTreeAdapter(),
      ...this.scanWindows(),
    };
  }

  scanWindows(): ScanWindowAdapters {
    return {
      windows: new MemoryScanWindowsAdapter<WindowId>(),
      baselines: new MemoryScanWindowsAdapter<RepositoryRoot>(),
    };
  }

  serviceAdapters(io: Io): ServiceAdapters {
    return {
      git: new GitAdapter(io),
      scratch: new ScratchAdapter(),
      cache: new ScanCacheAdapter(),
      documents: new ScanDocumentsAdapter(),
      staging: new ScopeStagingAdapter(io),
      surveys: this.setupSurveys(),
    };
  }

  testHashes(io: Io, languages: PublishedLanguages): TestHashes {
    return new TestHashesAdapter({
      source: new SourceFilesAdapter(io),
      repositoryFiles: new RepositoryFilesAdapter(io),
      testReports: new ReadTestReportsUseCase(new TestReportsAdapter(io)),
      languages,
    });
  }

  sensorFindings(ports: SensorFindingsFilesPorts): SensorFindingsFiles {
    return new SensorFindingsFilesAdapter(ports);
  }

  sensorResults(
    catalog: Pick<SensorCatalog, "sensorsInEffect">,
    ports: SensorFindingsFilesPorts,
  ): ReadSensorResults {
    return new ReadSensorResultsUseCase({
      catalog,
      files: this.sensorFindings(ports),
    });
  }

  discoverScanners(io: Io): DiscoverScanners {
    return new DiscoverScannersUseCase(new InstalledScannerManifests(io));
  }

  policyDocuments(io: Io): PolicyDocuments {
    return new PolicyDocumentsAdapter(io);
  }

  previewSetup(surveys: SetupSurveyRepository): PreviewSetup {
    return new PreviewSetupUseCase({ surveys });
  }

  setupSurveys(): SetupSurveyRepository {
    return new MemorySetupSurveysAdapter();
  }

  runScan(ports: RunPorts, phases: RunPhases): RunScan {
    return new RunScanUseCase(ports, phases, this);
  }

  checkLanguages(ports: ChooseCheckLanguagesPorts): ChooseCheckLanguages {
    return new ChooseCheckLanguagesUseCase(ports);
  }

  repositoryCheckLanguages(io: Io): ChooseCheckLanguages {
    return this.checkLanguages({
      lock: new ScanLockAdapter(io),
      config: new ConfigAdapter(io, ["scanners"]),
      scanners: new SyncScannersAdapter(io),
    });
  }

  recorder(sink: ScanSink, runLog: RunLog | null): RunRecorderService {
    return new RunRecorderService(sink, runLog);
  }

  visualisation(io: Io): VisualisationUseCases {
    return new VisualisationUseCases(
      visualisationFresh(
        {
          ...new FreshPortsWiring(io).ports([]),
          views: new ViewAdapter(io),
          changes: new ChangesAdapter(io),
          windows: new WindowsAdapter(io),
        },
        (root) => ({
          scan: requestFrom([resolve(root.value), "--extract"], io).request,
        }),
      ),
    );
  }
}
