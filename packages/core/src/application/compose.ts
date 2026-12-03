import type { Analysis } from "../domain/analysis/analysis.port.js";
import { CheckFlags } from "../domain/analysis/check-flags.value-object.js";
import { CheckedFinding } from "../domain/analysis/checked-findings.value-object.js";
import type { Digest } from "../domain/analysis/digest.port.js";
import type { FindingsRepository } from "../domain/analysis/findings.repository.js";
import { FindingsFileReading } from "../domain/analysis/findings-file-reading.value-object.js";
import type { PublishedLanguages } from "../domain/analysis/published-languages.port.js";
import type { SourceFiles } from "../domain/analysis/source-files.port.js";
import type { TestReports } from "../domain/analysis/test-reports.port.js";
import {
  TestsDigest,
  type TestsDigestPorts,
} from "../domain/analysis/tests-digest.value-object.js";
import type { ConfigRepository } from "../domain/configuration/config.repository.js";
import type {
  ConfigurationPorts,
  SetupReads,
} from "../domain/configuration/configuration-ports.port.js";
import type { PolicyRepository } from "../domain/configuration/policy.repository.js";
import type { Confirm } from "../domain/describing/confirm.port.js";
import type { Describer } from "../domain/describing/describer.port.js";
import type { ResponsibilitiesRepository } from "../domain/describing/responsibilities.repository.js";
import type { BaselineRepository } from "../domain/history/baseline.repository.js";
import type { LanguageRule } from "../domain/language-rule.js";
import type { PluginPorts } from "../domain/plugins/plugin-ports.port.js";
import { Repository } from "../domain/repository.js";
import type {
  PlanRequest,
  ScanPlanView,
} from "../domain/run/plan-request.value-object.js";
import type { RunLogRepository } from "../domain/run/run-log.repository.js";
import type { RunningScan, Scan } from "../domain/run/scan.port.js";
import type { ScanOutcome } from "../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../domain/run/scan-request.value-object.js";
import type { LiveRowFacts } from "../domain/run/settled-missed-modules.value-object.js";
import type { ScanEvent } from "../domain/scan-event.js";
import type { SensorRow } from "../domain/scan-plan.js";
import type {
  ScannerQueries,
  Scanners,
  SyncScanners,
} from "../domain/scanning/scanners.port.js";
import type { ScanStaging } from "../domain/sensing/scan-staging.port.js";
import type { SelectionFiles } from "../domain/sensing/selection-files.port.js";
import type { SensorCatalog } from "../domain/sensing/sensor-catalog.port.js";
import type { Sensors } from "../domain/sensing/sensors.port.js";
import type { Clock } from "../domain/shared/clock.port.js";
import type { Git } from "../domain/shared/git.port.js";
import { PluginName } from "../domain/shared/plugin-name.value-object.js";
import type { ProcessControl, Say } from "../domain/shared/process.port.js";
import type { RepositoryFiles } from "../domain/shared/repository-files.port.js";
import { RepositoryRoot } from "../domain/shared/repository-root.value-object.js";
import type { ScanLock } from "../domain/shared/scan-lock.port.js";
import type { StructureRepository } from "../domain/structure-repository.js";
import type { Changes } from "../domain/visualisation/changes.port.js";
import type { HistoricalScanRepository } from "../domain/visualisation/historical-scan.repository.js";
import type { ViewRepository } from "../domain/visualisation/view.repository.js";
import type { Windows } from "../domain/visualisation/windows.port.js";
import type {
  CheckReport,
  CheckRequest,
} from "./analysis/check-repository/check-repository.port.js";
import { CheckRepositoryUseCase } from "./analysis/check-repository/check-repository.use-case.js";
import type { GrammarRules } from "./analysis/ports/grammar-rules.js";
import type { Parsing } from "./analysis/ports/parsing.js";
import type {
  ParsedFindings,
  ReportOutcome,
} from "./analysis/report-findings/report-findings.port.js";
import { ReportFindingsUseCase } from "./analysis/report-findings/report-findings.use-case.js";
import { STRUCTURE_SENSOR_NAME } from "./analysis/sense-structure.js";
import type { AddForbidRequest } from "./configuration/add-forbid/add-forbid.port.js";
import { AddForbidUseCase } from "./configuration/add-forbid/add-forbid.use-case.js";
import type { ApplySetupInput } from "./configuration/apply-setup/apply-setup.port.js";
import { ApplySetupUseCase } from "./configuration/apply-setup/apply-setup.use-case.js";
import type { BuildSetupChangesInput } from "./configuration/build-setup-changes/build-setup-changes.port.js";
import { BuildSetupChangesUseCase } from "./configuration/build-setup-changes/build-setup-changes.use-case.js";
import type { EditKeyRequest } from "./configuration/edit-key/edit-key.port.js";
import { EditKeyUseCase } from "./configuration/edit-key/edit-key.use-case.js";
import { MigratePolicyUseCase } from "./configuration/migrate-policy/migrate-policy.use-case.js";
import { ReadKeySchemaUseCase } from "./configuration/read-key-schema/read-key-schema.use-case.js";
import type { ReadSetupInput } from "./configuration/read-setup/read-setup.port.js";
import { ReadSetupUseCase } from "./configuration/read-setup/read-setup.use-case.js";
import type { RecommendPolicyInput } from "./configuration/recommend-policy/recommend-policy.port.js";
import { RecommendPolicyUseCase } from "./configuration/recommend-policy/recommend-policy.use-case.js";
import type { SurveyRequestInput } from "./configuration/services/setup-survey.service.js";
import { SurveySetupUseCase } from "./configuration/survey-setup/survey-setup.use-case.js";
import type { TrySetupInput } from "./configuration/try-setup/try-setup.port.js";
import { TrySetupUseCase } from "./configuration/try-setup/try-setup.use-case.js";
import type { WriteConfigEditsRequest } from "./configuration/write-config-edits/write-config-edits.port.js";
import { WriteConfigEditsUseCase } from "./configuration/write-config-edits/write-config-edits.use-case.js";
import { CheckDescriptionsUseCase } from "./describing/check-descriptions/check-descriptions.use-case.js";
import { DescribeFilesUseCase } from "./describing/describe-files/describe-files.use-case.js";
import { DescribeModulesUseCase } from "./describing/describe-modules/describe-modules.use-case.js";
import { DescribeRecordedUseCase } from "./describing/describe-recorded/describe-recorded.use-case.js";
import { FindDescribeGapUseCase } from "./describing/find-describe-gap/find-describe-gap.use-case.js";
import { FindDescriberGapsUseCase } from "./describing/find-describer-gaps/find-describer-gaps.use-case.js";
import { IsDescriberRegisteredUseCase } from "./describing/is-describer-registered/is-describer-registered.use-case.js";
import { LocateDescriberUseCase } from "./describing/locate-describer/locate-describer.use-case.js";
import { ReadDescriberUseCase } from "./describing/read-describer/read-describer.use-case.js";
import { ReadDescribingSettingsUseCase } from "./describing/read-describing-settings/read-describing-settings.use-case.js";
import { ReadResponsibilityUseCase } from "./describing/read-responsibility/read-responsibility.use-case.js";
import { DiagnoseSetupUseCase } from "./plugins/diagnose-setup/diagnose-setup.use-case.js";
import { DiscoverPluginsUseCase } from "./plugins/discover-plugins/discover-plugins.use-case.js";
import {
  type PlanPhases,
  PlanScanUseCase,
} from "./run/plan-scan/plan-scan.use-case.js";
import {
  type FreshSources,
  ReadFreshStructureUseCase,
} from "./run/read-fresh-structure/read-fresh-structure.use-case.js";
import { AsyncDriverService } from "./run/services/async-driver.service.js";
import { EventQueueService } from "./run/services/event-queue.service.js";
import { FlowContextService } from "./run/services/flow-context.service.js";
import {
  type RunPhases,
  type RunPorts,
  ScanFlowService,
} from "./run/services/scan-flow.service.js";
import { SyncDriverService } from "./run/services/sync-driver.service.js";
import { DetectLanguagesUseCase } from "./scanning/detect-languages/detect-languages.use-case.js";
import { DiscoverScannersUseCase } from "./scanning/discover-scanners/discover-scanners.use-case.js";
import { ExtractScansUseCase } from "./scanning/extract-scans/extract-scans.use-case.js";
import { ExtractScansSyncUseCase } from "./scanning/extract-scans-sync/extract-scans-sync.use-case.js";
import { FindLanguageGapsUseCase } from "./scanning/find-language-gaps/find-language-gaps.use-case.js";
import { ReadCachedScansUseCase } from "./scanning/read-cached-scans/read-cached-scans.use-case.js";
import { ReadScannerSetupUseCase } from "./scanning/read-scanner-setup/read-scanner-setup.use-case.js";
import type { ExtractionPorts } from "./scanning/services/extraction-process.service.js";
import { FindCommitGapsUseCase } from "./sensing/find-commit-gaps/find-commit-gaps.use-case.js";
import { FindMissedModulesUseCase } from "./sensing/find-missed-modules/find-missed-modules.use-case.js";
import { FindProgramGapsUseCase } from "./sensing/find-program-gaps/find-program-gaps.use-case.js";
import { FindReadinessGapsUseCase } from "./sensing/find-readiness-gaps/find-readiness-gaps.use-case.js";
import { FindSensorGapsUseCase } from "./sensing/find-sensor-gaps/find-sensor-gaps.use-case.js";
import { PlanSensorsUseCase } from "./sensing/plan-sensors/plan-sensors.use-case.js";
import { ReadRunConfigUseCase } from "./sensing/read-run-config/read-run-config.use-case.js";
import type { ReadSensorResults } from "./sensing/read-sensor-results/read-sensor-results.port.js";
import { ReadSensorResultsUseCase } from "./sensing/read-sensor-results/read-sensor-results.use-case.js";
import { ReadSensorRowsUseCase } from "./sensing/read-sensor-rows/read-sensor-rows.use-case.js";
import type { ReplaySensors } from "./sensing/replay-sensors/replay-sensors.port.js";
import { ReplaySensorsUseCase } from "./sensing/replay-sensors/replay-sensors.use-case.js";
import { RunSensorsUseCase } from "./sensing/run-sensors/run-sensors.use-case.js";
import { SelectSensorsUseCase } from "./sensing/select-sensors/select-sensors.use-case.js";
import { SensorPlanningService } from "./sensing/services/sensor-planning.service.js";
import {
  type SensorFindingsFiles,
  SensorResultsService,
} from "./sensing/services/sensor-results.service.js";
import { SensorRunService } from "./sensing/services/sensor-run.service.js";
import { SensorSelectionService } from "./sensing/services/sensor-selection.service.js";
import { InstalledSensorsService } from "./services/installed-sensors.service.js";
import { AddToViewUseCase } from "./visualisation/add-to-view/add-to-view.use-case.js";
import { AskCallersUseCase } from "./visualisation/ask-callers/ask-callers.use-case.js";
import { AskPathUseCase } from "./visualisation/ask-path/ask-path.use-case.js";
import { AskUsedByUseCase } from "./visualisation/ask-used-by/ask-used-by.use-case.js";
import { AskUsesUseCase } from "./visualisation/ask-uses/ask-uses.use-case.js";
import { ChangeViewUseCase } from "./visualisation/change-view/change-view.use-case.js";
import { CheckViewsUseCase } from "./visualisation/check-views/check-views.use-case.js";
import { CreateViewUseCase } from "./visualisation/create-view/create-view.use-case.js";
import { DiffViewUseCase } from "./visualisation/diff-view/diff-view.use-case.js";
import { FocusViewUseCase } from "./visualisation/focus-view/focus-view.use-case.js";
import { FoldViewUseCase } from "./visualisation/fold-view/fold-view.use-case.js";
import { ListViewFilesUseCase } from "./visualisation/list-view-files/list-view-files.use-case.js";
import { ListViewsUseCase } from "./visualisation/list-views/list-views.use-case.js";
import { LookUpViewUseCase } from "./visualisation/look-up-view/look-up-view.use-case.js";
import { NoteViewUseCase } from "./visualisation/note-view/note-view.use-case.js";
import { RemoveFromViewUseCase } from "./visualisation/remove-from-view/remove-from-view.use-case.js";
import { RemoveViewUseCase } from "./visualisation/remove-view/remove-view.use-case.js";
import { RenameViewUseCase } from "./visualisation/rename-view/rename-view.use-case.js";
import { ReorderViewNotesUseCase } from "./visualisation/reorder-view-notes/reorder-view-notes.use-case.js";
import { RuleViewUseCase } from "./visualisation/rule-view/rule-view.use-case.js";
import { SaveViewUseCase } from "./visualisation/save-view/save-view.use-case.js";
import type { MemoisedComparisonsService } from "./visualisation/services/memoised-comparisons.service.js";
import { SetViewUseCase } from "./visualisation/set-view/set-view.use-case.js";
import { ShowViewUseCase } from "./visualisation/show-view/show-view.use-case.js";

interface CommonPorts {
  analysis: Analysis;
  sensors: Sensors;
  catalog: SensorCatalog;
  files: SelectionFiles;
  describer: Describer;
  responsibilities: ResponsibilitiesRepository;
  git: Git;
  structure: StructureRepository;
  findings: FindingsRepository;
  policy: PolicyRepository;
  config: ConfigRepository;
  runLog: RunLogRepository;
  lock: ScanLock;
  confirm: Confirm;
  clock: Clock;
  process: ProcessControl;
  source: SourceFiles;
  repositoryFiles: RepositoryFiles;
  digest: Digest;
  parsing: Parsing;
  grammarRules: GrammarRules;
  languages: PublishedLanguages;
  testReports: TestReports;
}

export interface ScanPorts extends CommonPorts {
  scanners: Scanners;
  liveRows?: { facts(root: string): LiveRowFacts };
}

export interface SyncPorts extends CommonPorts {
  scanners: SyncScanners;
}

function runPorts(ports: CommonPorts): RunPorts {
  return {
    git: ports.git,
    structure: ports.structure,
    lock: ports.lock,
    runLog: ports.runLog,
    clock: ports.clock,
    process: ports.process,
  };
}

export interface SensingServicePorts {
  sensors: Sensors;
  catalog: SensorCatalog;
  files: SelectionFiles;
  config: ConfigRepository;
  findings: FindingsRepository;
  clock: Clock;
}

export class SensingServices {
  readonly selection: SensorSelectionService;
  readonly planning: SensorPlanningService;
  readonly running: SensorRunService;

  constructor(private readonly ports: SensingServicePorts) {
    this.selection = new SensorSelectionService(ports.catalog);
    this.planning = new SensorPlanningService(ports.files);
    this.running = new SensorRunService(ports);
  }

  replay(
    process: Pick<ProcessControl, "limits">,
    staging: ScanStaging,
    results: SensorResultsService,
  ): ReplaySensors {
    return new ReplaySensorsUseCase({
      catalog: this.ports.catalog,
      config: this.ports.config,
      process,
      selection: this.selection,
      planning: this.planning,
      running: this.running,
      results,
      staging,
    });
  }
}

export interface SensorResultsWiringPorts extends TestsDigestPorts {
  catalog: Pick<SensorCatalog, "sensorsInEffect">;
  findings: Pick<FindingsRepository, "readAll" | "readOverlays">;
}

export class SensorResultsWiring {
  constructor(private readonly ports: SensorResultsWiringPorts) {}

  service(): SensorResultsService {
    return new SensorResultsService({
      catalog: this.ports.catalog,
      findings: this.ports.findings,
      files: this.files(),
    });
  }

  reader(): ReadSensorResults {
    return new ReadSensorResultsUseCase(this.service());
  }

  private files(): SensorFindingsFiles {
    const ports = this.ports;

    return {
      gather: (say, root, repository, allowed) => {
        const at = RepositoryRoot.of(root);
        const reading = new FindingsFileReading(
          PluginName.of(STRUCTURE_SENSOR_NAME),
          new TestsDigest(ports).freshnessFor(at, repository),
          { skip: [], allowed },
        );
        const outcomes = reading.outcomes(ports.findings.readAll(at));

        for (const outcome of outcomes) {
          const notice = reading.notice(outcome);

          if (notice !== null) {
            say("stderr", notice);
          }
        }

        return outcomes;
      },
      violationKeys: (sensor, record) =>
        new CheckedFinding(
          PluginName.of(STRUCTURE_SENSOR_NAME),
          PluginName.parse(sensor),
          record,
        ).candidate().keys,
      testsHash: (root, repository) =>
        new TestsDigest(ports).current(RepositoryRoot.of(root), repository),
    };
  }
}

function bindDecisions(
  ports: CommonPorts,
  scanning: ExtractionPorts,
): Omit<RunPhases, "extractScans"> {
  const sensing = new SensingServices(ports);
  const describing = {
    describer: ports.describer,
    confirm: ports.confirm,
    clock: ports.clock,
    responsibilities: ports.responsibilities,
  };

  return {
    discoverScanners: () =>
      new DiscoverScannersUseCase(scanning.scanners).discover(),
    readScannerSetup: (root) =>
      new ReadScannerSetupUseCase(scanning.config).read(root),
    readRunConfig: (root, skipRetired) =>
      new ReadRunConfigUseCase(ports.config).read(
        RepositoryRoot.of(root),
        skipRetired,
      ),
    locateDescriber: (root) =>
      new LocateDescriberUseCase(ports.describer).locate(
        RepositoryRoot.of(root),
      ),
    selectSensors: (input) =>
      new SelectSensorsUseCase(sensing.selection).select(input),
    planSensors: (input) =>
      new PlanSensorsUseCase(sensing.planning).plan(input),
    detectLanguages: (input) =>
      new DetectLanguagesUseCase(scanning.scanners).detect(input),
    findLanguageGaps: (detected) =>
      new FindLanguageGapsUseCase().find(detected),
    describingSettings: (describer, root) =>
      new ReadDescribingSettingsUseCase(ports.describer).read(
        describer,
        RepositoryRoot.of(root),
      ),
    findCommitGaps: (input) => new FindCommitGapsUseCase().find(input),
    findDescriberGaps: (input) =>
      new FindDescriberGapsUseCase(ports.describer).find(input),
    findProgramGaps: (input) =>
      new FindProgramGapsUseCase(ports.sensors).find(input),
    isDescriberRegistered: (located) =>
      new IsDescriberRegisteredUseCase().isRegistered(located),
    findReadinessGaps: (input) =>
      new FindReadinessGapsUseCase(ports.sensors).find(input),
    describeFiles: (input) =>
      new DescribeFilesUseCase(describing).describe(input),
    runSensors: (input) => new RunSensorsUseCase(sensing.running).run(input),
  };
}

export interface PlanningPorts {
  structure: Pick<StructureRepository, "read">;
  describer: Pick<Describer, "locate">;
  responsibilities: Pick<ResponsibilitiesRepository, "read">;
  findings: Pick<
    FindingsRepository,
    "measuredOf" | "readAll" | "readStructure"
  >;
  tests: { current(root: string): string | null };
  sensors: { registered(root: string): SensorRow[] };
  liveRows?: { facts(root: string): LiveRowFacts };
}

function planningOver(
  ports: CommonPorts,
  live?: { facts(root: string): LiveRowFacts },
): PlanningPorts {
  return {
    structure: ports.structure,
    describer: ports.describer,
    responsibilities: ports.responsibilities,
    findings: ports.findings,
    tests: {
      current: (root) =>
        new TestsDigest(ports).hashOf(RepositoryRoot.of(root), new Map()),
    },
    sensors: {
      registered: (root) =>
        new ReadSensorRowsUseCase(ports.config, ports.catalog).read(
          RepositoryRoot.of(root),
        ),
    },
    ...(live === undefined ? {} : { liveRows: live }),
  };
}

function liveFactsOf(live: {
  facts(root: string): LiveRowFacts;
}): (root: string) => LiveRowFacts {
  return (root) => live.facts(root);
}

function planPhasesOver(ports: PlanningPorts): PlanPhases {
  return {
    readSensorRows: (root) => ports.sensors.registered(root),
    readModules: (root) =>
      ports.structure.read(root).files.map(({ path }) => path),
    findSensorGaps: (root, rows, modules, edited, added) =>
      new FindSensorGapsUseCase(ports).find(
        RepositoryRoot.of(root),
        rows,
        modules,
        edited,
        added,
      ),
    findDescribeGap: (root, modules) =>
      new FindDescribeGapUseCase(ports).find(RepositoryRoot.of(root), modules),
    findMissedModules: (root, rows, found) =>
      new FindMissedModulesUseCase(ports).find(
        RepositoryRoot.of(root),
        rows,
        found,
      ),
    ...(ports.liveRows === undefined
      ? {}
      : { liveRowFacts: liveFactsOf(ports.liveRows) }),
  };
}

export interface DescribingPorts {
  describer: Describer;
  confirm: Confirm;
  clock: Clock;
  responsibilities: ResponsibilitiesRepository;
  runLog: RunLogRepository;
}

export function describingOver(ports: DescribingPorts) {
  return {
    describeModules: new DescribeModulesUseCase(ports),
    describeRecorded: new DescribeRecordedUseCase(ports),
    checkDescriptions: new CheckDescriptionsUseCase(ports),
    readDescriber: new ReadDescriberUseCase(ports.describer),
    describingSettings: new ReadDescribingSettingsUseCase(ports.describer),
    readResponsibility: new ReadResponsibilityUseCase(ports),
  };
}

export function createPlanner(
  ports: PlanningPorts,
): (request: PlanRequest) => Promise<ScanPlanView> {
  const phases = planPhasesOver(ports);

  return (request) =>
    Promise.resolve(new PlanScanUseCase(phases).plan(request));
}

function phasesOver(ports: ScanPorts): RunPhases {
  const scanning = {
    scanners: ports.scanners,
    structure: ports.structure,
    config: ports.config,
  };

  return {
    ...bindDecisions(ports, scanning),
    extractScans: (input) => new ExtractScansUseCase(scanning).extract(input),
  };
}

function syncPhasesOver(ports: SyncPorts): RunPhases {
  const scanning = {
    scanners: ports.scanners,
    structure: ports.structure,
    config: ports.config,
  };

  return {
    ...bindDecisions(ports, scanning),
    extractScans: (input) =>
      new ExtractScansSyncUseCase(scanning).extract(input),
  };
}

export function createScan(ports: ScanPorts): Scan {
  const run = runPorts(ports);
  const phases = phasesOver(ports);
  const plan = createPlanner(planningOver(ports, ports.liveRows));

  return {
    start(request: ScanRequest): RunningScan {
      const queue = new EventQueueService();
      const ctx = new FlowContextService(true, (event) => queue.push(event));

      ctx.flush = () => queue.drained();

      const outcome = Promise.resolve()
        .then(() =>
          new AsyncDriverService(new ScanFlowService(run, phases)).drive(
            request,
            ctx,
          ),
        )
        .finally(() => queue.close());

      return {
        events: queue.iterable(),
        outcome,
        async stop() {
          ctx.stopped = true;
          await ports.process.stopAll();
          ctx.lock?.release();
        },
      };
    },
    status: (repository) =>
      Promise.resolve(ports.lock.status(RepositoryRoot.of(repository))),
    plan,
  };
}

export function scanSync(
  request: ScanRequest,
  ports: SyncPorts,
  onEvent: (event: ScanEvent) => void,
): ScanOutcome {
  const ctx = new FlowContextService(false, onEvent);

  return new SyncDriverService(
    new ScanFlowService(runPorts(ports), syncPhasesOver(ports)),
  ).driveSync(request, ctx);
}

export interface FreshPorts extends SyncPorts {
  baselines: BaselineRepository;
  onScanEvent: (event: ScanEvent) => void;
}

export interface FreshRequest {
  scan: ScanRequest;
}

function freshSources(ports: FreshPorts, request: FreshRequest): FreshSources {
  return {
    isDirectory: (root) => ports.structure.exists(root),
    validateConfig: (root) => {
      ports.config.run(RepositoryRoot.of(root), false);
    },
    detect: (root) => {
      ports.scanners.discover();

      return ports.scanners.detect(RepositoryRoot.of(root));
    },
    readCached: (root, language) =>
      ports.scanners.readCached(RepositoryRoot.of(root), language),
    currentScans: (root, languages) => {
      const state = new ReadCachedScansUseCase(
        {
          readCached: (at, language) => ports.scanners.readCached(at, language),
          currentHash: (at, file) => ports.source.hashOf(at, file),
        },
        ports.git,
      ).stateOf(RepositoryRoot.of(root), languages);

      return state.state === "current" ? state.repository : null;
    },
    extract: () => scanSync(request.scan, ports, ports.onScanEvent),
  };
}

export function freshScansOver(
  ports: FreshPorts,
  request: FreshRequest,
  root: string,
): { repository: Repository; scanned: boolean } {
  return new ReadFreshStructureUseCase(freshSources(ports, request)).fresh(
    root,
  );
}

export function checkRepositoryFresh(
  ports: FreshPorts,
  say: Say,
  request: CheckRequest & FreshRequest,
): CheckReport {
  new CheckFlags(request.flags, request.policyFile !== null).refuseBadFor(
    request.named,
  );

  const { repository } = new ReadFreshStructureUseCase(
    freshSources(ports, request),
  ).fresh(request.root);

  return new CheckRepositoryUseCase({
    analysis: ports.analysis,
    policy: ports.policy,
    languages: ports.languages,
    results: new SensorResultsWiring(ports).reader(),
    baselines: ports.baselines,
    builtInSensor: PluginName.of(STRUCTURE_SENSOR_NAME),
  }).check(say, request, repository);
}

export function reportFindingsFresh(
  ports: FreshPorts,
  request: FreshRequest & {
    root: string;
    as: string | undefined;
    findingsDocument: () => ParsedFindings;
  },
): ReportOutcome {
  return new ReportFindingsUseCase({
    ...ports,
    builtInSensor: PluginName.of(STRUCTURE_SENSOR_NAME),
  }).report({
    root: request.root,
    as: request.as,
    findingsDocument: request.findingsDocument,
    repository: () =>
      new ReadFreshStructureUseCase(freshSources(ports, request)).fresh(
        request.root,
      ).repository,
  });
}

export interface VisualisationPorts {
  readonly views: ViewRepository;
  readonly git: Git;
  readonly changes: Changes;
  readonly windows: Windows;
  freshRepository(root: RepositoryRoot): Repository;
}

export interface HistoricalPorts {
  readonly git: Git;
  readonly scans: HistoricalScanRepository;
  readonly comparisons: MemoisedComparisonsService;
}

export interface VisualisationBase {
  views: VisualisationPorts["views"];
  changes: VisualisationPorts["changes"];
  windows: VisualisationPorts["windows"];
}

export function visualisationFresh(
  ports: FreshPorts & VisualisationBase,
  request: (root: string) => FreshRequest,
): VisualisationPorts {
  return {
    views: ports.views,
    git: ports.git,
    changes: ports.changes,
    windows: ports.windows,
    freshRepository: (root) =>
      freshScansOver(ports, request(root.value), root.value).repository,
  };
}

export function visualisationOver(ports: VisualisationPorts) {
  return {
    addToView: (request: Parameters<AddToViewUseCase["execute"]>[0]) =>
      new AddToViewUseCase(ports).execute(request),
    askCallers: (request: Parameters<AskCallersUseCase["execute"]>[0]) =>
      new AskCallersUseCase(ports).execute(request),
    askPath: (request: Parameters<AskPathUseCase["execute"]>[0]) =>
      new AskPathUseCase(ports).execute(request),
    askUsedBy: (request: Parameters<AskUsedByUseCase["execute"]>[0]) =>
      new AskUsedByUseCase(ports).execute(request),
    askUses: (request: Parameters<AskUsesUseCase["execute"]>[0]) =>
      new AskUsesUseCase(ports).execute(request),
    changeView: (request: Parameters<ChangeViewUseCase["execute"]>[0]) =>
      new ChangeViewUseCase(ports).execute(request),
    checkViews: (request: Parameters<CheckViewsUseCase["execute"]>[0]) =>
      new CheckViewsUseCase(ports).execute(request),
    createView: (request: Parameters<CreateViewUseCase["execute"]>[0]) =>
      new CreateViewUseCase(ports).execute(request),
    diffView: (request: Parameters<DiffViewUseCase["execute"]>[0]) =>
      new DiffViewUseCase(ports).execute(request),
    focusView: (request: Parameters<FocusViewUseCase["execute"]>[0]) =>
      new FocusViewUseCase(ports).execute(request),
    foldView: (request: Parameters<FoldViewUseCase["execute"]>[0]) =>
      new FoldViewUseCase(ports).execute(request),
    listViewFiles: (request: Parameters<ListViewFilesUseCase["execute"]>[0]) =>
      new ListViewFilesUseCase(ports).execute(request),
    listViews: (request: Parameters<ListViewsUseCase["execute"]>[0]) =>
      new ListViewsUseCase(ports).execute(request),
    lookUpView: (request: Parameters<LookUpViewUseCase["execute"]>[0]) =>
      new LookUpViewUseCase(ports).execute(request),
    noteView: (request: Parameters<NoteViewUseCase["execute"]>[0]) =>
      new NoteViewUseCase(ports).execute(request),
    removeFromView: (
      request: Parameters<RemoveFromViewUseCase["execute"]>[0],
    ) => new RemoveFromViewUseCase(ports).execute(request),
    removeView: (request: Parameters<RemoveViewUseCase["execute"]>[0]) =>
      new RemoveViewUseCase(ports).execute(request),
    renameView: (request: Parameters<RenameViewUseCase["execute"]>[0]) =>
      new RenameViewUseCase(ports).execute(request),
    reorderViewNotes: (
      request: Parameters<ReorderViewNotesUseCase["execute"]>[0],
    ) => new ReorderViewNotesUseCase(ports).execute(request),
    ruleView: (request: Parameters<RuleViewUseCase["execute"]>[0]) =>
      new RuleViewUseCase(ports).execute(request),
    saveView: (request: Parameters<SaveViewUseCase["execute"]>[0]) =>
      new SaveViewUseCase(ports).execute(request),
    setView: (request: Parameters<SetViewUseCase["execute"]>[0]) =>
      new SetViewUseCase(ports).execute(request),
    showView: (request: Parameters<ShowViewUseCase["execute"]>[0]) =>
      new ShowViewUseCase(ports).execute(request),
  };
}

export interface SetupReadsSources {
  plugins: Pick<
    PluginPorts,
    | "programs"
    | "commands"
    | "located"
    | "validators"
    | "repository"
    | "registrations"
  >;
  scanners: ScannerQueries;
}

export function setupReadsOver({
  plugins,
  scanners,
}: SetupReadsSources): SetupReads {
  return {
    languageRules: () => {
      scanners.discover();

      return scanners
        .installedPlugins()
        .flatMap(
          (scanner) => (scanner.manifest.languages ?? []) as LanguageRule[],
        );
    },
    cachedScans: (root) => {
      scanners.discover();

      const parts = scanners
        .detect(root)
        .map((language) => scanners.readCached(root, language));

      return parts.length > 0 && parts.every((part) => part !== null)
        ? Repository.join(parts as Repository[])
        : null;
    },
    sensors: () =>
      new InstalledSensorsService(plugins).read().sensors.map((sensor) => ({
        name: sensor.name,
        display: sensor.display,
        ...(sensor.description === undefined
          ? {}
          : { description: sensor.description }),
        runs_tests: sensor.runs_tests,
      })),
    describers: () =>
      new DiscoverPluginsUseCase(plugins)
        .discover(["describer"])
        .plugins.map((describer) => ({
          name: describer.name,
          display: describer.manifest.display,
          ...(describer.manifest.description === undefined
            ? {}
            : { description: describer.manifest.description }),
          runs_tests: false,
        })),
    diagnose: (root) => new DiagnoseSetupUseCase(plugins).diagnose(root, false),
  };
}

export class ConfigurationUseCases {
  constructor(private readonly ports: ConfigurationPorts) {}

  surveySetup(request: SurveyRequestInput) {
    return new SurveySetupUseCase(this.ports).execute(request);
  }

  buildSetupChanges(request: BuildSetupChangesInput) {
    return new BuildSetupChangesUseCase(this.ports).execute(request);
  }

  recommendPolicy(request: RecommendPolicyInput) {
    return new RecommendPolicyUseCase(this.ports).execute(request);
  }

  applySetup(request: ApplySetupInput) {
    return new ApplySetupUseCase(this.ports).execute(request);
  }

  trySetup(request: TrySetupInput) {
    return new TrySetupUseCase(this.ports).execute(request);
  }

  readSetup(request: ReadSetupInput) {
    return new ReadSetupUseCase(this.ports).execute(request);
  }

  editKey(request: EditKeyRequest) {
    return new EditKeyUseCase(this.ports).execute(request);
  }

  readKeySchema() {
    return new ReadKeySchemaUseCase(this.ports).execute();
  }

  migratePolicy(request: { root: RepositoryRoot }) {
    return new MigratePolicyUseCase(this.ports).execute(request);
  }

  addForbid(request: AddForbidRequest) {
    return new AddForbidUseCase(this.ports).execute(request);
  }

  writeConfigEdits(request: WriteConfigEditsRequest) {
    return new WriteConfigEditsUseCase(this.ports).execute(request);
  }
}
