import type { StructureSettings, UnmeasuredPart } from "@recognizer/core";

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
