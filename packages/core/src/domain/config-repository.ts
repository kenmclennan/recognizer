import type { ConfigDocument } from "./config-document.js";
import type { RepositoryText } from "./repository-text.js";
import type { StructureSettings } from "./structure-settings.js";

export interface SuiteEntry {
  name: string;
  language: string;
}

export interface ConfigRepository {
  scannerSetup(root: string): {
    scanners: Record<string, string>;
  };
  run(root: string, skipRetired: boolean): ConfigDocument | null;
  analysis(root: string, skipRetired: boolean): ConfigDocument | null;
  readsSensorConfig(): boolean;
  structureSettings(root: string): StructureSettings | "off";
  sensorSettings(
    config: ConfigDocument | null,
    name: string,
  ): Record<string, unknown>;
  tests(config: ConfigDocument | null): SuiteEntry[] | undefined;
  sensorConfig(root: string): ConfigDocument | null;
  text(root: string): RepositoryText;
  invalidReasons(root: string): string[] | null;
  saveText(root: string, text: string): void;
  setupDocument(root: string): {
    present: boolean;
    document: Record<string, unknown>;
  };
}
