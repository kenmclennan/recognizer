import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";

export interface ExtractScansSync {
  extract(input: ExtractScansInput): ExtractOutcome;
}
