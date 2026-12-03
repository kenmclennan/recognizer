import type { Extraction } from "../extraction.js";
import type { Repository } from "../repository.js";
import type { PluginProgress } from "../run/scan-event.event.js";
import type { PluginLimits, Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";

export interface ExtractCall {
  readonly root: RepositoryRoot;
  readonly language: string;
  readonly scanner: string;
  readonly commit: string | null;
  readonly modified: boolean | null;
  readonly limits: PluginLimits;
  readonly onEvent: (name: string, event: PluginProgress) => void;
  readonly say: Say;
}

export type ExtractResult =
  | {
      ok: true;
      entry: RunEntry;
      repository: Repository;
      modules: number;
      edges: number;
    }
  | { ok: false; entry: RunEntry; reason: string; message: string };

export interface InstalledScanner {
  readonly name: string;
  readonly command: string;
  readonly manifest: {
    languages?: unknown[];
    protocol: number;
    install: string;
  };
}

export interface ScannerDiscovery {
  readonly installed: number;
}

export interface ScannerSetup {
  readonly scanners: Record<string, string>;
}

export interface ScannerQueries {
  discover(): ScannerDiscovery;
  installedPlugins(): InstalledScanner[];
  detect(root: RepositoryRoot): string[];
  cachedExtraction(root: RepositoryRoot, language: string): Extraction | null;
  installedVersion(scanner: string): string | null;
  cachedLanguages(root: RepositoryRoot): string[];
  readCached(root: RepositoryRoot, language: string): Repository | null;
  scanFile(root: RepositoryRoot, language: string): string;
  currentHash(root: RepositoryRoot, file: string): string | null;
  currentProtocol(): number;
}

export interface Scanners extends ScannerQueries {
  extract(call: ExtractCall): Promise<ExtractResult>;
}

export interface SyncScanners extends ScannerQueries {
  extract(call: ExtractCall): ExtractResult;
}
