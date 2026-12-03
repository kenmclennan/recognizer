import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ScanRun } from "./scan-run.entity.js";

export type ScanRunAddition =
  | { readonly added: true }
  | { readonly added: false; readonly holder: ScanRun };

export interface ScanRunRepository {
  add(root: RepositoryRoot, run: ScanRun): ScanRunAddition;
  find(root: RepositoryRoot): ScanRun | null;
  save(root: RepositoryRoot, run: ScanRun): void;
}
