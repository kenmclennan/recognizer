import {
  type ChooseCheckLanguages,
  type ChooseCheckLanguagesPorts,
  ChooseCheckLanguagesUseCase,
  type DiscoverScanners,
  DiscoverScannersUseCase,
  type Git,
  type HistoricalScan,
  type HistoricalScanRepository,
  type LimiterService,
  type PolicyDocuments,
  type PreviewSetup,
  PreviewSetupUseCase,
  type PublishedLanguages,
  type ReadSensorResults,
  ReadSensorResultsUseCase,
  ReadTestReportsUseCase,
  type RepositoryRoot,
  type RunLog,
  type RunPhases,
  type RunPorts,
  RunRecorderService,
  type RunRecorders,
  type RunScan,
  RunScanUseCase,
  type Scan,
  type ScanCacheRepository,
  type ScanRoots,
  type ScanSink,
  type ScanWindowRepository,
  type Scratch,
  type SensorCatalog,
  type SensorFindingsFiles,
  type SetupSurveyRepository,
  type TestHashes,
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
import { WorkTreeAdapter } from "./adapters/filesystem/work-tree-adapter.js";
import { GitAdapter } from "./adapters/git/git-adapter.js";
import { GitHistoricalScanAdapter } from "./adapters/git/git-historical-scan-adapter.js";
import { MemoryScanWindowsAdapter } from "./adapters/memory/memory-scan-windows-adapter.js";
import { MemorySetupSurveysAdapter } from "./adapters/memory/memory-setup-surveys-adapter.js";
import { InstalledScannerManifests } from "./adapters/plugins/installed-scanners.js";
import { SyncScannersAdapter } from "./adapters/plugins/scanners-adapter.js";
import { ScopeStagingAdapter } from "./adapters/plugins/scope-staging-adapter.js";
import { TestReportsAdapter } from "./adapters/plugins/test-reports-adapter.js";
import { ScratchAdapter } from "./adapters/system/scratch-adapter.js";
import type { Io } from "./cli.js";
import type { ServiceAdapters } from "./serve/service.js";

export interface ScanWindowAdapters {
  readonly windows: ScanWindowRepository<WindowId>;
  readonly baselines: ScanWindowRepository<RepositoryRoot>;
}

export interface HistoryAdapters extends ScanWindowAdapters {
  readonly cache: ScanCacheRepository;
  readonly workTree: WorkTree;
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
}
