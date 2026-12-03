import type {
  ExtractCall,
  ExtractOutcome,
  ExtractResult,
  ExtractScansInput,
} from "../../../domain/scanning/scanners.port.js";

export interface ExtractScans {
  extract(
    input: ExtractScansInput,
  ): Generator<ExtractCall, ExtractOutcome, ExtractResult>;
}
