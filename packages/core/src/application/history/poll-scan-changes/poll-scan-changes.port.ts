import type { ScanChanges } from "../../../domain/history/scan-baseline.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type ScanChangesPoll =
  | { readonly changed: false }
  | { readonly changed: true; readonly changes: ScanChanges };

export interface PollScanChanges {
  execute(key: string, root: RepositoryRoot): Promise<ScanChangesPoll>;
}
