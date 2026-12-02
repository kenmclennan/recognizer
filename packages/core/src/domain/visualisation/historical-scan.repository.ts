import type { CommitId } from "../shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ScanFileText } from "./scan-cache.repository.js";

export type Failed = { readonly ok: false; readonly reason: string };

export type ScansAt =
  | { readonly ok: true; readonly scans: readonly ScanFileText[] }
  | Failed;

export interface HistoricalScanRepository {
  scansAt(
    root: RepositoryRoot,
    commit: CommitId,
    paths: readonly string[],
  ): Promise<ScansAt>;
}
