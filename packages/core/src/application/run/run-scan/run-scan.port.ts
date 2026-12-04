import type { ConfigDocument } from "../../../domain/configuration/config-document.value-object.js";
import type {
  DescribeFilesInput,
  FindDescriberGapsInput,
} from "../../../domain/describing/describer.port.js";
import type { DescribingSettings } from "../../../domain/describing/describing-settings.value-object.js";
import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import type {
  RunLog,
  RunLogRepository,
} from "../../../domain/run/run-log.repository.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";
import type { ScanOutcome } from "../../../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../../../domain/run/scan-request.value-object.js";
import type { ScanSink } from "../../../domain/run/scan-sink.port.js";
import type { DetectLanguagesInput } from "../../../domain/scanning/detected-languages.value-object.js";
import type {
  ExtractCall,
  ExtractOutcome,
  ExtractResult,
  ExtractScansInput,
  ScannerDiscovery,
  ScannerSetup,
} from "../../../domain/scanning/scanners.port.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { CheckLanguages } from "../../../domain/sensing/check-languages.value-object.js";
import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { SensorPlan } from "../../../domain/sensing/sensor-planner.domain-service.js";
import type { SensorSelection } from "../../../domain/sensing/sensor-selector.domain-service.js";
import type {
  CommitGapsInput,
  ProgramGapsInput,
  ReadinessInput,
  RunSensorsInput,
  SensorPlanInput,
  SensorSelectionInput,
} from "../../../domain/sensing/sensors.port.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { ProcessControl } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanLock } from "../../../domain/shared/scan-lock.port.js";
import type { FlowContextService } from "../services/flow-context.service.js";
import type { RunRecorderService } from "../services/run-recorder.service.js";

export interface RunPhases {
  discoverScanners(): ScannerDiscovery;
  readScannerSetup(root: RepositoryRoot): ScannerSetup;
  readRunConfig(
    root: RepositoryRoot,
    skipRetired: boolean,
  ): ConfigDocument | null;
  locateDescriber(root: RepositoryRoot): LocatedDescriber;
  selectSensors(input: SensorSelectionInput): SensorSelection;
  planSensors(input: SensorPlanInput): SensorPlan;
  detectLanguages(input: DetectLanguagesInput): string[];
  findLanguageGaps(detected: string[]): Gap[];
  describingSettings(
    describer: NonNullable<LocatedDescriber["describer"]>,
    root: RepositoryRoot,
  ): DescribingSettings;
  findCommitGaps(input: CommitGapsInput): Gap[];
  findDescriberGaps(input: FindDescriberGapsInput): Gap[];
  findProgramGaps(input: ProgramGapsInput): Gap[];
  isDescriberRegistered(located: LocatedDescriber): boolean;
  chooseCheckLanguages(
    root: RepositoryRoot,
    detected: readonly string[],
  ): CheckLanguages;
  findReadinessGaps(input: ReadinessInput): Gap[];
  extractScans(
    input: ExtractScansInput,
  ): Generator<ExtractCall, ExtractOutcome, ExtractResult>;
  runScanner(call: ExtractCall): Promise<ExtractResult> | ExtractResult;
  describeFiles(input: DescribeFilesInput): Promise<DescribeResult>;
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

export interface RunScan {
  flow(
    request: ScanRequest,
    ctx: FlowContextService,
  ): Generator<RunStep, ScanOutcome, unknown>;
}

export interface RunScans {
  runScan(ports: RunPorts, phases: RunPhases): RunScan;
}

export interface RunRecorders {
  recorder(sink: ScanSink, runLog: RunLog | null): RunRecorderService;
}
