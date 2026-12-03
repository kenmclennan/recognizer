import type { Gap } from "../../../domain/sensing/gap.value-object.js";

export interface FindLanguageGaps {
  find(detected: readonly string[]): Gap[];
}
