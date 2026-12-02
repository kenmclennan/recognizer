import {
  type ApplyEvent as CoreApplyEvent,
  type DoctorReport,
  SetupChanges,
  type SetupChoices,
  type Survey,
} from "@recognizer/core";

export {
  Baseline,
  type BaselineEntry,
  type BuiltChanges,
  bodyLength,
  ChangeClassification,
  type ChangeGroup,
  type ChangeStep,
  type Citation,
  COMPLEXITY_LIMIT,
  CORE_KEYS,
  type Condition,
  carryMeasured,
  comparePlugins,
  complexityUnmeasured,
  createPlanner,
  DescribeGap,
  DescriberRef,
  type DoctorReport,
  type DroppedCard,
  type DroppedRunner,
  describeRateMs,
  duplicationUnmeasured,
  type EditOutcome,
  type EntryCard,
  type EstimateAnswer,
  type EstimatePart,
  type EstimateRequest,
  estimateFrom,
  estimateParts,
  type FileChange,
  type FindingEntry,
  type FindingNote,
  FindingSentence,
  type ForbidCard,
  FreshnessScope,
  findingsByModuleFrom,
  functionLength,
  type Identity,
  type IgnoreCard,
  type InstalledSensorEntry,
  importText,
  type KeyEntry,
  KeyLookup,
  type KeySchema,
  KeySchemas,
  KeyValue,
  LIBRARY_API_HINT,
  type LineKind,
  type LineStatus,
  type Listing,
  LONG_FUNCTION,
  libraryApiHint,
  linesDuplicated,
  type Manifest,
  type ManifestRead,
  type Mark,
  MarkedChanges,
  type MarkedFile,
  type MemberFile,
  type MemberMarkKind,
  MemberMarks,
  type MemberMarksInput,
  type MemberScan,
  MemberTokens,
  type ModuleAnalysis as Analysis,
  type ModuleMetrics,
  matchKind,
  measuredInputs,
  measuredLength,
  measuredModules,
  measureFolders,
  measureModules as analyse,
  type NamedRunRecord,
  NameStatus,
  orderDuplication,
  type PaneDescriber,
  type PaneSensor,
  type PartSpec,
  type PlanFacts,
  type PlanMode,
  type PlannedChange,
  type PlannedWork,
  type PlanningPorts,
  PlanRequest,
  type PlanRow,
  type PluginEvent,
  type PluginKind,
  PluginManifest,
  PluginProtocol,
  POLICY_RECOMMENDATION_PROMPT,
  POLICY_RECOMMENDATION_SCHEMA,
  type PolicyCard,
  PRINCIPLES,
  type Principle,
  ProposedCard,
  type ProtocolJudgement,
  type PublishedKey,
  type PublishedKeys,
  planScan,
  principleName,
  principleOf,
  type Recommendation,
  type RunnerChoice,
  ruleText,
  type ScanHistory,
  ScanIntent,
  ScanPlanView,
  ScanTicks,
  type SensorFreshness,
  type SensorRow,
  type Sentence,
  type SentenceRecord,
  type Setting,
  type SettingsPane,
  SettingsPanes,
  SetupChanges,
  type SetupChoices,
  type SetupMark,
  type SetupProblem,
  ShellCommand,
  type StructureSettings,
  type SuiteRef,
  type SuiteTickEntry,
  type Survey,
  type SurveyCheck,
  type SurveyFix,
  type SurveyLanguage,
  type SurveyNote,
  type SurveyPolicy,
  type SurveyRunner,
  type SurveySuite,
  type SurveyTool,
  scanHistory,
  senseStructure as structureSensor,
  type TickState,
  type Token,
  type TokenRole,
  type TryEvent,
  unusedTestOnlySentence,
  type Variant,
  ViolationId,
  ViolationRanking,
  violationText,
} from "@recognizer/core";
export {
  diagnosisDocumentOf,
  diagnosisOf,
} from "./adapters/filesystem/diagnosis-translator.js";
export {
  findingRecordOf,
  readSensorFindings,
  sensorFindingsDocument,
} from "./adapters/filesystem/findings-translator.js";
export { parsePolicy } from "./adapters/filesystem/policy-translator.js";
export { readRepository } from "./adapters/filesystem/scan-translator.js";
export {
  serialiseView,
  validateView,
} from "./adapters/filesystem/view-translator.js";
export {
  AWAKE_GAP_MS,
  AWAKE_TICK_MS,
  type AwakeClock,
  createAwakeClock,
  systemAwakeClock,
} from "./awake-clock.js";
export {
  parseBaseline,
  serialiseBaseline,
} from "./baseline-document.js";
export { parseKeySchema } from "./config-keys.js";
export {
  type Config,
  parseConfig,
  SensorSettings,
  type TestSuite,
} from "./config-parse.js";
export { InputError } from "./errors.js";
export {
  type CouplingRow,
  metricsLine,
  metricsTable,
} from "./folder-metrics.js";
export type { Fix, Gap } from "./gap.js";
export { gapText, isGap } from "./gap.js";
export {
  addSection,
  listKeys,
  setValue,
  unsetValue,
} from "./key-text.js";
export { check } from "./library-check.js";
export {
  checkLink,
  isLink,
  type Link,
  type LinkParse,
  parseLink,
} from "./link.js";
export {
  type Overlay,
  validateOverlay,
} from "./overlays.js";
export { type PolicyProblem, PolicyProblems } from "./policy-problems.js";
export {
  type Responsibilities,
  type ResponsibilityEntry,
  toResponsibility,
  validateResponsibilities,
} from "./responsibilities.js";
export {
  buildFreshness,
  type Freshness,
  type Measured,
  moduleOf,
} from "./result-freshness.js";
export type { RunEntry, RunPhase, RunRecord } from "./run-log.js";
export {
  judgeScanVersion,
  SCAN_BREAKING_VERSIONS,
  SCAN_SCHEMA_VERSION,
  type ScanVersionVerdict,
  validateAcceptedScan,
  validateScan,
} from "./scan.js";
export type {
  RunFailure,
  RunGap,
  ScanRunPhase,
  ScanRunRecord,
} from "./scan-marker.js";
export {
  type IdlePhase,
  idlePhases,
  nothingRanText,
  parseScanArgs,
} from "./scan-phases.js";
export type ApplyEvent = CoreApplyEvent<DoctorReport>;
export const buildChanges = (survey: Survey, choices: SetupChoices) =>
  SetupChanges.of(survey).build(choices);
export { IDLE_POLL_MS } from "@recognizer/core";
export { SETUP_SKILL } from "./skills.js";
export { resolveStructureSettings } from "./structure-sensor.js";
