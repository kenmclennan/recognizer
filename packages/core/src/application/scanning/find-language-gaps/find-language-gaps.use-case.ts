import type { Gap } from "../../../domain/gap.js";
import { DetectedLanguages } from "../../../domain/scanning/detected-languages.value-object.js";
import type { FindLanguageGaps } from "./find-language-gaps.port.js";

export class FindLanguageGapsUseCase implements FindLanguageGaps {
  find(detected: readonly string[]): Gap[] {
    return DetectedLanguages.of(detected).gaps();
  }
}
