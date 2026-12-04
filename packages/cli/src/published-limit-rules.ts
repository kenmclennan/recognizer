import {
  LONG_FUNCTION,
  type PublishedLimits,
  type StructureSettings,
} from "@recognizer/core";

export class PublishedLimitRules {
  private constructor(private readonly structure: StructureSettings | "off") {}

  static of(structure: StructureSettings | "off"): PublishedLimitRules {
    return new PublishedLimitRules(structure);
  }

  limits(): PublishedLimits {
    const { structure } = this;
    const off = structure === "off";

    return {
      longFunction:
        off || !structure.warnings.long_function
          ? LONG_FUNCTION
          : structure.long_function_limit,
      cells: [
        {
          metric: "complexity",
          direction: "above",
          value:
            off || !structure.warnings.complexity
              ? null
              : structure.complexity_limit,
          tone: "amber",
        },
      ],
    };
  }
}
