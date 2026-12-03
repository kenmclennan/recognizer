import type { Repository } from "../repository.js";
import type { RepositoryWireFields } from "./repository-wire.value-object.js";
import type { ScanFileText } from "./scan-cache.repository.js";
import type { ScanLocation } from "./scan-location.value-object.js";

export interface StructureScan {
  readonly file: string;
  readonly language: string;
  readonly repository: RepositoryWireFields;
}

export interface StructureRead {
  readonly scans: StructureScan[];
  readonly notices: string[];
}

export type HistoricalReply =
  | { ok: false; reason: string }
  | ({ ok: true } & Record<string, unknown>);

export type ReadScanFile =
  | { readonly ok: true; readonly repository: Repository }
  | {
      readonly ok: false;
      readonly stage: "read" | "parse";
      readonly detail: string;
    };

export interface ScanDocumentRepository {
  text(location: ScanLocation): ScanFileText;
  file(location: ScanLocation, options: { validate: boolean }): ReadScanFile;
  structure(files: readonly ScanFileText[]): StructureRead;
  typedHistorical(reply: HistoricalReply): HistoricalReply;
  repositoryOf(files: readonly ScanFileText[]): Repository | null;
}
