import {
  COMPLEXITY_LIMIT,
  DEFAULT_DUPLICATION_SETTINGS,
  type DuplicationSettings,
  LONG_FUNCTION,
} from "@recognizer/core";

export const STRUCTURE_SENSOR_VERSION = "23";

export interface StructureSettings {
  duplication: false | DuplicationSettings;
  entry_points: string[];
  entry_annotations: string[];
  warnings: {
    cycle: boolean;
    orphan: boolean;
    unused_exports: boolean;
    private_imports: boolean;
    long_function: boolean;
    complexity: boolean;
  };
  long_function_limit: number;
  complexity_limit: number;
}

export const DEFAULT_STRUCTURE_SETTINGS: StructureSettings = {
  duplication: { ...DEFAULT_DUPLICATION_SETTINGS },
  entry_points: [],
  entry_annotations: [],
  warnings: {
    cycle: true,
    orphan: true,
    unused_exports: false,
    private_imports: true,
    long_function: true,
    complexity: true,
  },
  long_function_limit: LONG_FUNCTION,
  complexity_limit: COMPLEXITY_LIMIT,
};

interface GivenWarnings {
  cycle?: boolean;
  unused_exports?: boolean;
  private_imports?: boolean;
  long_function?: boolean | { limit: number };
  complexity?: boolean | { limit: number };
  orphan?: boolean | { entry_points?: string[]; entry_annotations?: string[] };
}

interface Given {
  duplication?: false | Partial<DuplicationSettings>;
  warnings?: GivenWarnings;
}

export class GivenStructureSettings {
  constructor(private readonly given: Readonly<Record<string, unknown>>) {}

  resolved(): StructureSettings {
    const given = this.given as Given;
    const defaults = DEFAULT_STRUCTURE_SETTINGS.warnings;
    const orphan = given.warnings?.orphan ?? true;
    const longFunction = given.warnings?.long_function ?? true;
    const complexity = given.warnings?.complexity ?? true;
    const duplication = given.duplication;

    return {
      duplication:
        duplication === false
          ? false
          : { ...DEFAULT_DUPLICATION_SETTINGS, ...(duplication ?? {}) },
      entry_points:
        typeof orphan === "object" ? [...(orphan.entry_points ?? [])] : [],
      entry_annotations:
        typeof orphan === "object" ? [...(orphan.entry_annotations ?? [])] : [],
      warnings: {
        cycle: given.warnings?.cycle ?? defaults.cycle,
        orphan: orphan !== false,
        unused_exports:
          given.warnings?.unused_exports ?? defaults.unused_exports,
        private_imports:
          given.warnings?.private_imports ?? defaults.private_imports,
        long_function: longFunction !== false,
        complexity: complexity !== false,
      },
      long_function_limit:
        typeof longFunction === "object"
          ? longFunction.limit
          : DEFAULT_STRUCTURE_SETTINGS.long_function_limit,
      complexity_limit:
        typeof complexity === "object"
          ? complexity.limit
          : DEFAULT_STRUCTURE_SETTINGS.complexity_limit,
    };
  }
}
