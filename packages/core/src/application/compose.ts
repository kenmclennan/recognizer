import type { ConfigRepository } from "../domain/configuration/config.repository.js";
import type {
  ConfigurationPorts,
  SetupReads,
} from "../domain/configuration/configuration-ports.port.js";
import type { PolicyRepository } from "../domain/configuration/policy.repository.js";
import type { FindingsRepository } from "../domain/findings-repository.js";
import type { BaselineRepository } from "../domain/history/baseline.repository.js";
import type { LanguageRule } from "../domain/language-rule.js";
import { Repository } from "../domain/repository.js";
import type { ScanOutcome } from "../domain/run/scan-outcome.js";
import type { PlanRequest, ScanPlanView } from "../domain/run/scan-plan.js";
import type { ScanRequest } from "../domain/run/scan-request.js";
import type { LiveRowFacts } from "../domain/run/settled-missed-modules.js";
import type { RunLogRepository } from "../domain/run-log-repository.js";
import type { ScanEvent } from "../domain/scan-event.js";
import type { SensorRow } from "../domain/scan-plan.js";
import type {
  ScannerQueries,
  Scanners,
  SyncScanners,
} from "../domain/scanning/scanners.port.js";
import type { Clock } from "../domain/shared/clock.port.js";
import type { Git } from "../domain/shared/git.port.js";
import type { ProcessControl, Say } from "../domain/shared/process.port.js";
import type { RepositoryFiles } from "../domain/shared/repository-files.port.js";
import { RepositoryRoot } from "../domain/shared/repository-root.value-object.js";
import type { ScanLock } from "../domain/shared/scan-lock.port.js";
import type { StructureRepository } from "../domain/structure-repository.js";
import {
  type CheckReport,
  type CheckRequest,
  checkRepository,
  refuseBadCheckRequest,
} from "./analysis/check-repository.js";
import type { Analysis } from "./analysis/ports/analysis.js";
import type { Digest } from "./analysis/ports/digest.js";
import type { GrammarRules } from "./analysis/ports/grammar-rules.js";
import type { Parsing } from "./analysis/ports/parsing.js";
import type { PublishedLanguages } from "./analysis/ports/published-languages.js";
import type { SourceFiles } from "./analysis/ports/source-files.js";
import type { TestReports } from "./analysis/ports/test-reports.js";
import {
  type ReportOutcome,
  reportFindings,
} from "./analysis/report-findings.js";
import { testsHashOf } from "./analysis/tests-hash.js";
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
import { checkDescriptions } from "./describing/check-descriptions.js";
import { describeFiles } from "./describing/describe-files.js";
import { describeModules } from "./describing/describe-modules.js";
import { describeRecorded } from "./describing/describe-recorded.js";
import { describingSettings } from "./describing/describing-settings.js";
import { findDescribeGap } from "./describing/find-describe-gap.js";
import { findDescriberGaps } from "./describing/find-describer-gaps.js";
import type { DescribingPorts } from "./describing/internal/describing-ports.js";
import { isDescriberRegistered } from "./describing/is-describer-registered.js";
import { locateDescriber } from "./describing/locate-describer.js";
import type { Confirm } from "./describing/ports/confirm.js";
import type { Describer } from "./describing/ports/describer.js";
import { readDescriber } from "./describing/read-describer.js";
import { readResponsibility } from "./describing/read-responsibility.js";
import { diagnose } from "./plugins/diagnose.js";
import { discoverPlugins } from "./plugins/discover-plugins.js";
import { readInstalledSensors } from "./plugins/installed-sensors.js";
import type { PluginPorts } from "./plugins/internal/plugin-ports.js";
import { type FreshSources, freshStructure } from "./run/fresh-structure.js";
import { drive } from "./run/internal/async-driver.js";
import { EventQueue } from "./run/internal/event-queue.js";
import { FlowContext } from "./run/internal/flow-context.js";
import { driveSync } from "./run/internal/sync-driver.js";
import type { RunPhases } from "./run/phases.js";
import type { PlanPhases } from "./run/plan-scan.js";
import { planScan } from "./run/plan-scan.js";
import type { RunningScan, Scan } from "./run/ports/scan.js";
import type { RunPorts } from "./run/scan-flow.js";
import { DetectLanguagesUseCase } from "./scanning/detect-languages/detect-languages.use-case.js";
import { DiscoverScannersUseCase } from "./scanning/discover-scanners/discover-scanners.use-case.js";
import { ExtractScansUseCase } from "./scanning/extract-scans/extract-scans.use-case.js";
import { ExtractScansSyncUseCase } from "./scanning/extract-scans-sync/extract-scans-sync.use-case.js";
import { FindLanguageGapsUseCase } from "./scanning/find-language-gaps/find-language-gaps.use-case.js";
import { ReadCachedScansUseCase } from "./scanning/read-cached-scans/read-cached-scans.use-case.js";
import { ReadScannerSetupUseCase } from "./scanning/read-scanner-setup/read-scanner-setup.use-case.js";
import type { ExtractionPorts } from "./scanning/services/extraction-process.service.js";
import { findCommitGaps } from "./sensing/find-commit-gaps.js";
import { findMissedModules } from "./sensing/find-missed-modules.js";
import { findProgramGaps } from "./sensing/find-program-gaps.js";
import { findReadinessGaps } from "./sensing/find-readiness-gaps.js";
import { findSensorGaps } from "./sensing/find-sensor-gaps.js";
import type { SensingPorts } from "./sensing/internal/sensing-ports.js";
import { planSensors } from "./sensing/plan-sensors.js";
import type { SelectionFiles } from "./sensing/ports/selection-files.js";
import type { SensorCatalog } from "./sensing/ports/sensor-catalog.js";
import type { Sensors } from "./sensing/ports/sensors.js";
import { readRunConfig } from "./sensing/read-run-config.js";
import { readSensorRows } from "./sensing/read-sensor-rows.js";
import { runSensors } from "./sensing/run-sensors.js";
import { selectSensors } from "./sensing/select-sensors.js";
import { addToView } from "./visualisation/add-to-view.js";
import { askCallers } from "./visualisation/ask-callers.js";
import { askPath } from "./visualisation/ask-path.js";
import { askUsedBy } from "./visualisation/ask-used-by.js";
import { askUses } from "./visualisation/ask-uses.js";
import { changeView } from "./visualisation/change-view.js";
import { checkViews } from "./visualisation/check-views.js";
import { createView } from "./visualisation/create-view.js";
import { diffView } from "./visualisation/diff-view.js";
import { focusView } from "./visualisation/focus-view.js";
import { foldView } from "./visualisation/fold-view.js";
import type { VisualisationPorts } from "./visualisation/internal/visualisation-ports.js";
import { listViewFiles } from "./visualisation/list-view-files.js";
import { listViews } from "./visualisation/list-views.js";
import { lookUpView } from "./visualisation/look-up-view.js";
import { noteView } from "./visualisation/note-view.js";
import { removeFromView } from "./visualisation/remove-from-view.js";
import { removeView } from "./visualisation/remove-view.js";
import { renameView } from "./visualisation/rename-view.js";
import { reorderViewNotes } from "./visualisation/reorder-view-notes.js";
import { ruleView } from "./visualisation/rule-view.js";
import { saveView } from "./visualisation/save-view.js";
import { setView } from "./visualisation/set-view.js";
import { showView } from "./visualisation/show-view.js";

interface CommonPorts {
  analysis: Analysis;
  sensors: Sensors;
  catalog: SensorCatalog;
  files: SelectionFiles;
  describer: Describer;
  responsibilities: DescribingPorts["responsibilities"];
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

function bindDecisions(
  ports: CommonPorts,
  scanning: ExtractionPorts,
): Omit<RunPhases, "extractScans"> {
  const sensing: SensingPorts = {
    sensors: ports.sensors,
    config: ports.config,
    clock: ports.clock,
    catalog: ports.catalog,
    files: ports.files,
    findings: ports.findings,
  };
  const describing: DescribingPorts = {
    describer: ports.describer,
    confirm: ports.confirm,
    clock: ports.clock,
    responsibilities: ports.responsibilities,
    runLog: ports.runLog,
  };

  return {
    discoverScanners: () =>
      new DiscoverScannersUseCase(scanning.scanners).discover(),
    readScannerSetup: (root) =>
      new ReadScannerSetupUseCase(scanning.config).read(root),
    readRunConfig: (root, skipRetired) =>
      readRunConfig(sensing, root, skipRetired),
    locateDescriber: (root) => locateDescriber(describing, root),
    selectSensors: (input) => selectSensors(sensing, input),
    planSensors: (input) => planSensors(sensing, input),
    detectLanguages: (input) =>
      new DetectLanguagesUseCase(scanning.scanners).detect(input),
    findLanguageGaps: (detected) =>
      new FindLanguageGapsUseCase().find(detected),
    describingSettings: (describer, root) =>
      describingSettings(describing, describer, root),
    findCommitGaps: (input) => findCommitGaps(input),
    findDescriberGaps: (input) => findDescriberGaps(describing, input),
    findProgramGaps: (input) => findProgramGaps(sensing, input),
    isDescriberRegistered,
    findReadinessGaps: (input) => findReadinessGaps(sensing, input),
    describeFiles: (input) => describeFiles(describing, input),
    runSensors: (input) => runSensors(sensing, input),
  };
}

export interface PlanningPorts {
  structure: Pick<StructureRepository, "read">;
  describer: Pick<Describer, "locate">;
  responsibilities: Parameters<typeof findDescribeGap>[0]["responsibilities"];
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
      current: (root) => testsHashOf(ports, root, new Map()),
    },
    sensors: {
      registered: (root) =>
        readSensorRows({ config: ports.config, catalog: ports.catalog }, root),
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
      findSensorGaps(ports, root, rows, modules, edited, added),
    findDescribeGap: (root, modules) => findDescribeGap(ports, root, modules),
    findMissedModules: (root, rows, found) =>
      findMissedModules(ports, root, rows, found),
    ...(ports.liveRows === undefined
      ? {}
      : { liveRowFacts: liveFactsOf(ports.liveRows) }),
  };
}

export function describingOver(ports: DescribingPorts) {
  return {
    describeModules: (request: Parameters<typeof describeModules>[1]) =>
      describeModules(ports, request),
    describeRecorded: (request: Parameters<typeof describeRecorded>[1]) =>
      describeRecorded(ports, request),
    checkDescriptions: (request: Parameters<typeof checkDescriptions>[1]) =>
      checkDescriptions(ports, request),
    readDescriber: (root: string) => readDescriber(ports, root),
    describingSettings: (
      describer: Parameters<typeof describingSettings>[1],
      root: string,
    ) => describingSettings(ports, describer, root),
    readResponsibility: (request: Parameters<typeof readResponsibility>[1]) =>
      readResponsibility(ports, request),
  };
}

export function createPlanner(
  ports: PlanningPorts,
): (request: PlanRequest) => Promise<ScanPlanView> {
  const phases = planPhasesOver(ports);

  return (request) => Promise.resolve(planScan(phases, request));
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
      const queue = new EventQueue();
      const ctx = new FlowContext(true, (event) => queue.push(event));

      ctx.flush = () => queue.drained();

      const outcome = Promise.resolve()
        .then(() => drive(request, run, phases, ctx))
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
  const ctx = new FlowContext(false, onEvent);

  return driveSync(request, runPorts(ports), syncPhasesOver(ports), ctx);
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
          currentHash: (at, file) => ports.source.hashOf(at.value, file),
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
  return freshStructure(freshSources(ports, request), root);
}

export function checkRepositoryFresh(
  ports: FreshPorts,
  say: Say,
  request: CheckRequest & FreshRequest,
): CheckReport {
  refuseBadCheckRequest(request);

  const { repository } = freshStructure(
    freshSources(ports, request),
    request.root,
  );

  return checkRepository(ports, say, request, repository);
}

export function reportFindingsFresh(
  ports: FreshPorts,
  request: FreshRequest & {
    root: string;
    as: string | undefined;
    findingsText: () => string;
  },
): ReportOutcome {
  return reportFindings(ports, {
    root: request.root,
    as: request.as,
    findingsText: request.findingsText,
    repository: () =>
      freshStructure(freshSources(ports, request), request.root).repository,
  });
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
      freshScansOver(ports, request(root), root).repository,
  };
}

export function visualisationOver(ports: VisualisationPorts) {
  return {
    addToView: (request: Parameters<typeof addToView>[1]) =>
      addToView(ports, request),
    askCallers: (request: Parameters<typeof askCallers>[1]) =>
      askCallers(ports, request),
    askPath: (request: Parameters<typeof askPath>[1]) =>
      askPath(ports, request),
    askUsedBy: (request: Parameters<typeof askUsedBy>[1]) =>
      askUsedBy(ports, request),
    askUses: (request: Parameters<typeof askUses>[1]) =>
      askUses(ports, request),
    changeView: (request: Parameters<typeof changeView>[1]) =>
      changeView(ports, request),
    checkViews: (request: Parameters<typeof checkViews>[1]) =>
      checkViews(ports, request),
    createView: (request: Parameters<typeof createView>[1]) =>
      createView(ports, request),
    diffView: (request: Parameters<typeof diffView>[1]) =>
      diffView(ports, request),
    focusView: (request: Parameters<typeof focusView>[1]) =>
      focusView(ports, request),
    foldView: (request: Parameters<typeof foldView>[1]) =>
      foldView(ports, request),
    listViewFiles: (request: Parameters<typeof listViewFiles>[1]) =>
      listViewFiles(ports, request),
    listViews: (request: Parameters<typeof listViews>[1]) =>
      listViews(ports, request),
    lookUpView: (request: Parameters<typeof lookUpView>[1]) =>
      lookUpView(ports, request),
    noteView: (request: Parameters<typeof noteView>[1]) =>
      noteView(ports, request),
    removeFromView: (request: Parameters<typeof removeFromView>[1]) =>
      removeFromView(ports, request),
    removeView: (request: Parameters<typeof removeView>[1]) =>
      removeView(ports, request),
    renameView: (request: Parameters<typeof renameView>[1]) =>
      renameView(ports, request),
    reorderViewNotes: (request: Parameters<typeof reorderViewNotes>[1]) =>
      reorderViewNotes(ports, request),
    ruleView: (request: Parameters<typeof ruleView>[1]) =>
      ruleView(ports, request),
    saveView: (request: Parameters<typeof saveView>[1]) =>
      saveView(ports, request),
    setView: (request: Parameters<typeof setView>[1]) =>
      setView(ports, request),
    showView: (request: Parameters<typeof showView>[1]) =>
      showView(ports, request),
  };
}

export interface SetupReadsSources {
  plugins: Pick<
    PluginPorts,
    "programs" | "validators" | "repository" | "registrations"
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
      readInstalledSensors(plugins).sensors.map((sensor) => ({
        name: sensor.name,
        display: sensor.display,
        ...(sensor.description === undefined
          ? {}
          : { description: sensor.description }),
        runs_tests: sensor.runs_tests,
      })),
    describers: () =>
      discoverPlugins(plugins, ["describer"]).plugins.map((describer) => ({
        name: describer.name,
        display: describer.manifest.display,
        ...(describer.manifest.description === undefined
          ? {}
          : { description: describer.manifest.description }),
        runs_tests: false,
      })),
    diagnose: (root) => diagnose(plugins, root.value, false),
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
