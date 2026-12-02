import type { Extraction } from "../../../domain/extraction.js";
import type { Repository } from "../../../domain/repository.js";
import type { RunEntry } from "../../../domain/run-record.js";
import type { PluginProgress } from "../../../domain/scan-event.js";
import type { PluginLimits, Say } from "../../../domain/shared/process.port.js";

export interface ExtractCall {
  root: string;
  language: string;
  scanner: string;
  commit: string | null;
  modified: boolean | null;
  limits: PluginLimits;
  onEvent: (name: string, event: PluginProgress) => void;
  say: Say;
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
  name: string;
  command: string;
  manifest: { languages?: unknown[]; protocol: number; install: string };
}

export interface ScannerQueries {
  discover(): { installed: number };
  installedPlugins(): InstalledScanner[];
  detect(root: string): string[];
  cachedExtraction(root: string, language: string): Extraction | null;
  installedVersion(scanner: string): string | null;
  cachedLanguages(root: string): string[];
  readCached(root: string, language: string): Repository | null;
  scanFile(root: string, language: string): string;
  currentProtocol(): number;
}

export interface Scanners extends ScannerQueries {
  extract(call: ExtractCall): Promise<ExtractResult>;
}

export interface SyncScanners extends ScannerQueries {
  extract(call: ExtractCall): ExtractResult;
}
