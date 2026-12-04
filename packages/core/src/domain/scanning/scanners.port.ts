import type {
  InstalledPlugin,
  UnreadablePlugin,
} from "../plugins/installed-plugin.entity.js";
import type { InstalledScannerReads } from "../plugins/installed-scanner-reads.value-object.js";
import type { PluginFacts } from "../plugins/plugin-manifest.value-object.js";
import type { Repository } from "../repository.js";
import type { PhaseRecorder } from "../run/phase-recorder.port.js";
import type { PluginProgress } from "../run/scan-event.event.js";
import type { ScanSink } from "../run/scan-sink.port.js";
import type { Gap } from "../sensing/gap.value-object.js";
import type { PluginLimits, Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { CachedScan } from "./cached-scan.value-object.js";

export interface ExtractScansInput {
  readonly root: RepositoryRoot;
  readonly force: boolean;
  readonly commit: string | null;
  readonly modified: boolean | null;
  readonly detected: readonly string[];
  readonly scanners: readonly InstalledScanner[];
  readonly named: Readonly<Record<string, string>>;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
  readonly recorder: PhaseRecorder;
}

export type ExtractOutcome =
  | { readonly stopped: true }
  | { readonly stopped: false; readonly refused: readonly Gap[] }
  | {
      readonly stopped: false;
      readonly repository: Repository;
      readonly missing: readonly string[];
    };

export interface ExtractCall {
  readonly root: RepositoryRoot;
  readonly language: string;
  readonly scanner: InstalledScanner;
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
  readonly scanners: readonly InstalledPlugin[];
  readonly unreadable: readonly UnreadablePlugin[];
}

export interface ScannerSetup {
  readonly scanners: Readonly<Record<string, string>>;
}

export interface ScannerQueries {
  installedReads(): InstalledScannerReads;
  pluginFacts(): PluginFacts;
  detect(root: RepositoryRoot, scanners: readonly InstalledScanner[]): string[];
  installedVersion(scanner: InstalledScanner): string | null;
  cachedLanguages(root: RepositoryRoot): string[];
  readCached(root: RepositoryRoot, language: string): CachedScan;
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
