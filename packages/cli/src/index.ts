import {
  type ApplyEvent as CoreApplyEvent,
  type DoctorReport,
  SetupChanges,
  type SetupChoices,
} from "@recognizer/core";
import {
  type SurveyWire,
  SurveyWireMapping,
} from "./serve/setup-survey-wire.js";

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
  type Condition,
  CoreKeys,
  createPlanner,
  DescribeGap,
  DescriberRef,
  type DoctorReport,
  type DroppedRunner,
  DuplicatedLines,
  DuplicationRanking,
  type EditOutcome,
  Estimate,
  type EstimateAnswer,
  type EstimatePart,
  type EstimateRequest,
  type FileChange,
  type FindingEntry,
  type FindingNote,
  FindingNotes,
  FindingSentence,
  functionLength,
  type Identity,
  ImportText,
  type InstalledSensorEntry,
  type KeyEntry,
  KeyLookup,
  type KeySchema,
  KeySchemas,
  KeyValue,
  KindPattern,
  type LineKind,
  type LineStatus,
  type Listing,
  LONG_FUNCTION,
  type Manifest,
  type ManifestRead,
  type Mark,
  MarkedChanges,
  type MarkedFile,
  type Measured,
  MeasureKey,
  type MemberFile,
  type MemberMarkKind,
  MemberMarks,
  type MemberMarksInput,
  type MemberScan,
  MemberTokens,
  measuredLength,
  type NamedRunRecord,
  NameStatus,
  type PaneDescriber,
  type PaneSensor,
  type PartSpec,
  type PlanFacts,
  type PlanMode,
  type PlannedChange,
  type PlannedWork,
  type PlanningPorts,
  type PlanRequest,
  type PlanRow,
  PlanScanUseCase,
  Plugin,
  type PluginEvent,
  type PluginKind,
  PluginOrder,
  PluginProtocol,
  PRINCIPLES,
  type Principle,
  ProposedCard,
  type ProtocolJudgement,
  type PublishedKey,
  type PublishedKeys,
  principleName,
  principleOf,
  type RunnerChoice,
  type ScanHistory,
  type ScanIntent,
  ScanPlans,
  type ScanPlanView,
  type ScanTicks,
  type SensorRow,
  type Sentence,
  type SentenceRecord,
  type Setting,
  type SettingsPane,
  SettingsPanes,
  SetupChanges,
  type SetupChoices,
  type SetupProblem,
  ShellCommand,
  Staleness,
  type StructureSettings,
  type SuiteRef,
  type SuiteTickEntry,
  type TickState,
  type Token,
  type TokenRole,
  type TryEvent,
  type Variant,
  ViolatedRuleText,
  ViolationId,
  ViolationRanking,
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
  systemAwakeClock,
  TimerAwakeClock,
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
  IdlePhases,
  parseScanArgs,
} from "./scan-phases.js";
export {
  type ConfigWire,
  ConfigWireMapping,
  type SuiteWire,
} from "./serve/config-wire.js";
export type {
  DroppedCardWire,
  EntryCardWire,
  ForbidCardWire,
  IgnoreCardWire,
  PolicyCardWire,
  RecommendationWire,
} from "./serve/policy-recommendation-wire.js";
export {
  type SetupMarkWire,
  type SurveyCheckWire,
  type SurveyFixWire,
  type SurveyFolderWire,
  type SurveyLanguageWire,
  type SurveyNoteWire,
  type SurveyPolicyWire,
  type SurveyRunnerWire,
  type SurveySuiteWire,
  type SurveyToolWire,
  type SurveyWire,
  SurveyWireMapping,
} from "./serve/setup-survey-wire.js";
export type ApplyEvent = CoreApplyEvent<DoctorReport>;
export const buildChanges = (survey: SurveyWire, choices: SetupChoices) =>
  SetupChanges.of(SurveyWireMapping.read(survey).survey()).build(choices);
export { PublishedLimitRules } from "./published-limit-rules.js";
export { SETUP_SKILL } from "./skills.js";
export { resolveStructureSettings } from "./structure-sensor.js";
