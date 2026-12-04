import {
  type ConfigurationPorts,
  createScan,
  NoLiveRows,
  type PluginPorts,
  ReadDescriptionLinesUseCase,
  ReadTestReportsUseCase,
  type RepositoryRoot,
  type RepositoryStateDependencies,
  type Scan,
  type ScanPorts,
  setupReadsOver,
} from "../../src/index.js";
import { CoreRunScans } from "../support/run-scans.js";
import { FakeActiveRunRepository } from "./fake-active-run-repository.js";
import { FakeAgentFiles } from "./fake-agent-files.js";
import { FakeAnalysis } from "./fake-analysis.js";
import { FakeAppSettings } from "./fake-app-settings.js";
import { FakeAssistant } from "./fake-assistant.js";
import { FakeBaselineRepository } from "./fake-baseline-repository.js";
import { FakeChanges } from "./fake-changes.js";
import { FakeCheckSandbox } from "./fake-check-sandbox.js";
import { FakeClock } from "./fake-clock.js";
import { FakeConfigKeys } from "./fake-config-keys.js";
import { FakeConfigRepository } from "./fake-config-repository.js";
import { FakeConfigSchema } from "./fake-config-schema.js";
import { FakeConfirm } from "./fake-confirm.js";
import { FakeCurrentTests } from "./fake-current-tests.js";
import { FakeDescriber } from "./fake-describer.js";
import { FakeDigest } from "./fake-digest.js";
import { FakeDocumentValidators } from "./fake-document-validators.js";
import { FakeFindingsRepository } from "./fake-findings-repository.js";
import { FakeForge } from "./fake-forge.js";
import { FakeGit } from "./fake-git.js";
import { FakeKeyOwners } from "./fake-key-owners.js";
import { FakeKeyedText } from "./fake-keyed-text.js";
import { FakePluginCommands } from "./fake-plugin-commands.js";
import { FakePluginManifests } from "./fake-plugin-manifests.js";
import { FakePluginPrograms } from "./fake-plugin-programs.js";
import { FakePluginRegistrations } from "./fake-plugin-registrations.js";
import { FakePluginTemplates } from "./fake-plugin-templates.js";
import { FakePolicyDocuments } from "./fake-policy-documents.js";
import { FakePolicyRepository } from "./fake-policy-repository.js";
import { FakeProcess } from "./fake-process.js";
import { FakeProcessStarts } from "./fake-process-starts.js";
import { FakePrograms } from "./fake-programs.js";
import { FakePublishedLanguages } from "./fake-published-languages.js";
import { FakeRecentFolders } from "./fake-recent-folders.js";
import { FakeRecentViews } from "./fake-recent-views.js";
import { FakeRecordedScans } from "./fake-recorded-scans.js";
import { FakeRepositoryChecks } from "./fake-repository-checks.js";
import { FakeRepositoryFiles } from "./fake-repository-files.js";
import { FakeResponsibilitiesRepository } from "./fake-responsibilities-repository.js";
import { FakeRunLogRepository } from "./fake-run-log-repository.js";
import { FakeSampleRepositories } from "./fake-sample-repositories.js";
import { FakeScanCache } from "./fake-scan-cache.js";
import { FakeScanLock } from "./fake-scan-lock.js";
import { FakeScanStaging } from "./fake-scan-staging.js";
import { FakeScanTicks } from "./fake-scan-ticks.js";
import { FakeScanWindows } from "./fake-scan-windows.js";
import { FakeScanners } from "./fake-scanners.js";
import { FakeScopeStaging } from "./fake-scope-staging.js";
import { FakeScratch } from "./fake-scratch.js";
import { FakeSelectionFiles } from "./fake-selection-files.js";
import { FakeSensorCatalog } from "./fake-sensor-catalog.js";
import { FakeSensorFindingsFiles } from "./fake-sensor-findings-files.js";
import { FakeSensors } from "./fake-sensors.js";
import { FakeSetupFiles } from "./fake-setup-files.js";
import { FakeSetupScan } from "./fake-setup-scan.js";
import { FakeSetupSurveys } from "./fake-setup-surveys.js";
import { FakeSourceFiles } from "./fake-source-files.js";
import { FakeStructureRepository } from "./fake-structure-repository.js";
import { FakeSurveyPlugins } from "./fake-survey-plugins.js";
import { FakeTestHashes } from "./fake-test-hashes.js";
import { FakeTestReports } from "./fake-test-reports.js";
import { FakeViewRepository } from "./fake-view-repository.js";
import { FakeWindows } from "./fake-windows.js";
import { FakeWorkTree } from "./fake-work-tree.js";
import { FIXTURE_LANGUAGES } from "./fixture-languages.js";

export interface Fakes {
  active: FakeActiveRunRepository;
  agentFiles: FakeAgentFiles;
  appSettings: FakeAppSettings;
  recentFolders: FakeRecentFolders;
  recentViews: FakeRecentViews;
  scanTicks: FakeScanTicks;
  scanners: FakeScanners;
  analysis: FakeAnalysis;
  sensors: FakeSensors;
  catalog: FakeSensorCatalog;
  files: FakeSelectionFiles;
  describer: FakeDescriber;
  responsibilities: FakeResponsibilitiesRepository;
  git: FakeGit;
  forge: FakeForge;
  recordedScans: FakeRecordedScans;
  workTree: FakeWorkTree;
  structure: FakeStructureRepository;
  findings: FakeFindingsRepository;
  sensorFindings: FakeSensorFindingsFiles;
  policy: FakePolicyRepository;
  policyDocuments: FakePolicyDocuments;
  config: FakeConfigRepository;
  runLog: FakeRunLogRepository;
  lock: FakeScanLock;
  baseline: FakeBaselineRepository;
  currentTests: FakeCurrentTests;
  confirm: FakeConfirm;
  clock: FakeClock;
  process: FakeProcess;
  processStarts: FakeProcessStarts;
  source: FakeSourceFiles;
  digest: FakeDigest;
  languages: FakePublishedLanguages;
  testReports: FakeTestReports;
  testHashes: FakeTestHashes;
  changes: FakeChanges;
  views: FakeViewRepository;
  windows: FakeWindows;
  programs: FakePrograms;
  pluginCommands: FakePluginCommands;
  pluginManifests: FakePluginManifests;
  pluginPrograms: FakePluginPrograms;
  sampleRepositories: FakeSampleRepositories;
  documentValidators: FakeDocumentValidators;
  checkSandbox: FakeCheckSandbox;
  pluginRegistrations: FakePluginRegistrations;
  pluginTemplates: FakePluginTemplates;
  repositoryChecks: FakeRepositoryChecks;
  scratch: FakeScratch;
  scopeStaging: FakeScopeStaging;
  scanStaging: FakeScanStaging;
  scanCache: FakeScanCache;
  scanWindows: FakeScanWindows<RepositoryRoot>;
  setupFiles: FakeSetupFiles;
  repositoryFiles: FakeRepositoryFiles;
  surveyPlugins: FakeSurveyPlugins;
  assistant: FakeAssistant;
  setupScan: FakeSetupScan;
  setupSurveys: FakeSetupSurveys;
  configKeys: FakeConfigKeys;
  configSchema: FakeConfigSchema;
  keyedText: FakeKeyedText;
  keyOwners: FakeKeyOwners;
}

export function createFakes(commit: string | null = "c0ffee"): Fakes {
  const log: string[] = [];
  const structure = new FakeStructureRepository();
  const sensors = new FakeSensors(log);
  const findings = new FakeFindingsRepository();
  const process = new FakeProcess();
  const setupFiles = new FakeSetupFiles();
  const pluginRegistrations = new FakePluginRegistrations();
  const scratch = new FakeScratch();
  const programs = new FakePrograms();
  const pluginCommands = new FakePluginCommands(programs);
  const documentValidators = new FakeDocumentValidators();
  const source = new FakeSourceFiles();
  const repositoryFiles = new FakeRepositoryFiles(setupFiles);
  const digest = new FakeDigest();
  const languages = new FakePublishedLanguages(FIXTURE_LANGUAGES);
  const testReports = new FakeTestReports();
  const testHashes = new FakeTestHashes({
    source,
    repositoryFiles,
    testReports: new ReadTestReportsUseCase(testReports),
    languages,
  });

  sensors.findings = findings;

  process.onStop(() => sensors.releaseHeld());

  return {
    active: new FakeActiveRunRepository(),
    agentFiles: new FakeAgentFiles(),
    appSettings: new FakeAppSettings(),
    recentFolders: new FakeRecentFolders(),
    recentViews: new FakeRecentViews(),
    scanTicks: new FakeScanTicks(),
    scanners: new FakeScanners(structure, log),
    analysis: new FakeAnalysis(),
    sensors,
    catalog: new FakeSensorCatalog(sensors, pluginRegistrations),
    files: new FakeSelectionFiles(),
    describer: new FakeDescriber(),
    responsibilities: new FakeResponsibilitiesRepository(),
    git: new FakeGit(commit),
    forge: new FakeForge(),
    recordedScans: new FakeRecordedScans(),
    workTree: new FakeWorkTree(),
    structure,
    findings,
    sensorFindings: new FakeSensorFindingsFiles(findings, {
      testHashes,
      digest,
    }),
    policy: new FakePolicyRepository(),
    policyDocuments: new FakePolicyDocuments(),
    config: new FakeConfigRepository(sensors),
    runLog: new FakeRunLogRepository(),
    lock: new FakeScanLock(),
    baseline: new FakeBaselineRepository(),
    currentTests: new FakeCurrentTests(),
    confirm: new FakeConfirm(true),
    clock: new FakeClock(),
    process,
    processStarts: new FakeProcessStarts(),
    source,
    digest,
    languages,
    testReports,
    testHashes,
    changes: new FakeChanges(),
    views: new FakeViewRepository(),
    windows: new FakeWindows(),
    programs,
    pluginCommands,
    pluginManifests: new FakePluginManifests(
      pluginCommands,
      documentValidators,
    ),
    pluginPrograms: new FakePluginPrograms(programs),
    sampleRepositories: new FakeSampleRepositories(),
    documentValidators,
    checkSandbox: new FakeCheckSandbox(),
    pluginRegistrations,
    pluginTemplates: new FakePluginTemplates(),
    repositoryChecks: new FakeRepositoryChecks(),
    scratch,
    scanStaging: new FakeScanStaging(scratch),
    scopeStaging: new FakeScopeStaging(),
    scanCache: new FakeScanCache(),
    scanWindows: new FakeScanWindows<RepositoryRoot>(),
    setupFiles,
    repositoryFiles,
    surveyPlugins: new FakeSurveyPlugins(),
    assistant: new FakeAssistant(),
    setupScan: new FakeSetupScan(),
    setupSurveys: new FakeSetupSurveys(),
    configKeys: new FakeConfigKeys(),
    configSchema: new FakeConfigSchema(),
    keyedText: new FakeKeyedText(),
    keyOwners: new FakeKeyOwners(),
  };
}

export function portsOf(fakes: Fakes): ScanPorts {
  const {
    active,
    changes,
    views,
    windows,
    programs,
    pluginCommands,
    pluginManifests,
    pluginPrograms,
    sampleRepositories,
    documentValidators,
    checkSandbox,
    pluginRegistrations,
    pluginTemplates,
    repositoryChecks,
    scratch,
    scopeStaging,
    scanCache,
    scanWindows,
    setupFiles,
    surveyPlugins,
    assistant,
    setupScan,
    configKeys,
    keyedText,
    keyOwners,
    processStarts,
    sensorFindings,
    policyDocuments,
    ...scan
  } = fakes;

  return { ...scan, runScans: new CoreRunScans(), liveRows: new NoLiveRows() };
}

export function scanOver(fakes: Fakes): Scan {
  return createScan(portsOf(fakes));
}

export function repositoryStateDependenciesOf(
  fakes: Fakes,
): RepositoryStateDependencies {
  return {
    active: fakes.active,
    runLog: fakes.runLog,
    config: fakes.config,
    catalog: fakes.catalog,
    findings: fakes.findings,
    structure: fakes.structure,
    policy: fakes.policy,
    baseline: fakes.baseline,
    responsibilities: fakes.responsibilities,
    descriptions: new ReadDescriptionLinesUseCase(fakes),
    currentTests: fakes.currentTests,
    clock: fakes.clock,
  };
}

export function pluginPortsOf(fakes: Fakes): PluginPorts {
  return {
    programs: fakes.programs,
    commands: fakes.pluginCommands,
    manifests: fakes.pluginManifests,
    located: fakes.pluginPrograms,
    samples: fakes.sampleRepositories,
    validators: fakes.documentValidators,
    sandbox: fakes.checkSandbox,
    registrations: fakes.pluginRegistrations,
    templates: fakes.pluginTemplates,
    repository: fakes.repositoryChecks,
  };
}

export function configurationPortsOf(fakes: Fakes): ConfigurationPorts {
  return {
    files: fakes.setupFiles,
    listing: fakes.repositoryFiles,
    plugins: fakes.surveyPlugins,
    assistant: fakes.assistant,
    scan: fakes.setupScan,
    surveys: fakes.setupSurveys,
    keys: fakes.configKeys,
    keyedText: fakes.keyedText,
    keyOwners: fakes.keyOwners,
    config: fakes.config,
    policy: fakes.policy,
    policyDocuments: fakes.policyDocuments,
    programs: fakes.programs,
    lock: fakes.lock,
    clock: fakes.clock,
    json: JSON,
    version: "0.0.0-test",
    reads: setupReadsOver({
      plugins: pluginPortsOf(fakes),
      scanners: fakes.scanners,
    }),
  };
}
