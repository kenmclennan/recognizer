import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";
import type {
  ExtractCall,
  ExtractResult,
} from "../../../domain/scanning/scanners.port.js";

export interface ExtractScans {
  extract(
    input: ExtractScansInput,
  ): Generator<ExtractCall, ExtractOutcome, ExtractResult>;
}
