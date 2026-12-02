import type { Gap } from "../../../domain/gap.js";

export interface FindLanguageGaps {
  find(detected: readonly string[]): Gap[];
}
