import type { DetectLanguagesInput } from "../../../domain/scanning/detected-languages.value-object.js";

export interface DetectLanguages {
  detect(input: DetectLanguagesInput): string[];
}
