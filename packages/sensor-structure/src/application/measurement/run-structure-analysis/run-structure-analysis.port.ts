import type { StructureResult } from "../../../domain/measurement/structure/structure-sensing.value-object.js";
import type { StructureAnalysisInput } from "../services/structure-measuring.service.js";

export interface StructureRun {
  readonly sensed: StructureResult;
  readonly commit: string | null;
  readonly error: string | null;
}

export interface RunStructureAnalysis {
  run(input: StructureAnalysisInput): StructureRun;
}
