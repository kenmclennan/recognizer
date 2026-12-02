import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";

export interface ExtractScans {
  extract(input: ExtractScansInput): Promise<ExtractOutcome>;
}
