import type { PublishedLimits } from "../run/working-result.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ConfigDocument } from "./config-document.value-object.js";
import type { ConfigFile } from "./config-file.entity.js";

export interface SuiteEntry {
  readonly name: string;
  readonly language: string;
}

export interface RegisteredScanners {
  readonly scanners: Record<string, string>;
}

export interface SetupDocument {
  readonly present: boolean;
  readonly document: Record<string, unknown>;
}

export interface ConfigRepository {
  scannerSetup(root: RepositoryRoot): RegisteredScanners;
  run(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null;
  analysis(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null;
  readsSensorConfig(): boolean;
  publishedLimits(root: RepositoryRoot): PublishedLimits;
  sensorConfig(root: RepositoryRoot): ConfigDocument | null;
  load(root: RepositoryRoot): ConfigFile;
  save(file: ConfigFile): void;
  invalidReasons(root: RepositoryRoot): string[] | null;
  setupDocument(root: RepositoryRoot): SetupDocument;
}
