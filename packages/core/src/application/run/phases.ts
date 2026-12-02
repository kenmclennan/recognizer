import type { ConfigDocument } from "../../domain/configuration/config-document.entity.js";
import type {
  DescribeFilesInput,
  DescribeOutcome,
  FindDescriberGapsInput,
} from "../../domain/describing/describe-files.value-object.js";
import type { DescribingSettings } from "../../domain/describing/describing-settings.value-object.js";
import type { LocatedDescriber } from "../../domain/describing/located-describer.value-object.js";
import type { Gap } from "../../domain/gap.js";
import type { DetectLanguagesInput } from "../../domain/scanning/detected-languages.value-object.js";
import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../domain/scanning/extraction-request.value-object.js";
import type {
  ScannerDiscovery,
  ScannerSetup,
} from "../../domain/scanning/scanners.port.js";
import type { CommitGapsInput } from "../sensing/find-commit-gaps.js";
import type { ProgramGapsInput } from "../sensing/find-program-gaps.js";
import type { ReadinessInput } from "../sensing/find-readiness-gaps.js";
import type { SensorPlan, SensorPlanInput } from "../sensing/plan-sensors.js";
import type { RunSensorsInput } from "../sensing/run-sensors.js";
import type {
  SensorSelection,
  SensorSelectionInput,
} from "../sensing/select-sensors.js";

export interface RunPhases {
  discoverScanners(): ScannerDiscovery;
  readScannerSetup(root: string): ScannerSetup;
  readRunConfig(root: string, skipRetired: boolean): ConfigDocument | null;
  locateDescriber(root: string): LocatedDescriber;
  selectSensors(input: SensorSelectionInput): SensorSelection;
  planSensors(input: SensorPlanInput): SensorPlan;
  detectLanguages(input: DetectLanguagesInput): string[];
  findLanguageGaps(detected: string[]): Gap[];
  describingSettings(
    describer: NonNullable<LocatedDescriber["describer"]>,
    root: string,
  ): DescribingSettings;
  findCommitGaps(input: CommitGapsInput): Gap[];
  findDescriberGaps(input: FindDescriberGapsInput): Gap[];
  findProgramGaps(input: ProgramGapsInput): Gap[];
  isDescriberRegistered(located: LocatedDescriber): boolean;
  findReadinessGaps(input: ReadinessInput): Gap[];
  extractScans(
    input: ExtractScansInput,
  ): Promise<ExtractOutcome> | ExtractOutcome;
  describeFiles(input: DescribeFilesInput): Promise<DescribeOutcome>;
  runSensors(input: RunSensorsInput): Promise<void>;
}
