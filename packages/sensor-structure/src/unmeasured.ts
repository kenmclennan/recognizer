import type { UnmeasuredPart } from "@recognizer/core";
import type { StructureSettings } from "./domain/measurement/structure/structure-settings.value-object.js";

export function unmeasuredPartsOf(
  settings: StructureSettings,
): UnmeasuredPart[] {
  return [
    ...(settings.duplication === false
      ? [
          {
            part: "duplication",
            reason: "switched off by the duplication setting",
          },
        ]
      : []),
    ...(settings.warnings.complexity === false
      ? [
          {
            part: "complexity",
            reason: "switched off by the warnings.complexity setting",
          },
        ]
      : []),
  ];
}
