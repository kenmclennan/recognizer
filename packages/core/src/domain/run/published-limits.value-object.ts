import { LONG_FUNCTION } from "../function-length.js";
import type { StructureSettings } from "../structure-settings.js";

export interface PublishedLimits {
  readonly longFunction: number;
  readonly cells: readonly {
    metric: string;
    direction: "above" | "below";
    value: number | null;
    tone: "amber" | "red";
  }[];
}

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
