import {
  DEFAULT_DUPLICATION_SETTINGS,
  type DuplicationSettings,
} from "./duplication-settings.js";
import { COMPLEXITY_LIMIT, LONG_FUNCTION } from "./function-length.js";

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
