import type { PendingStart } from "../../../domain/run/running-work.value-object.js";
import type { StructureRowChanges } from "../../../domain/run/structure-row-state.value-object.js";
import type { RepositoryState } from "../../../domain/run/working-result.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type StateListener = (state: RepositoryState) => void;

export interface HoldRepositoryState {
  readonly root: RepositoryRoot;
  current(): RepositoryState;
  expectStart(start: PendingStart): void;
  releaseStart(start: PendingStart): void;
  scanAdopted(): void;
  scanSeeded(): void;
  scanChanged(changes: StructureRowChanges): void;
  active(): boolean;
  subscribe(listener: StateListener): () => void;
  rereadInstalled(): void;
  refresh(): void;
  testsDigestChanges(): number;
  readTestsDigest(): void;
  verifyTestsDigest(): void;
  workingTreeChanged(): void;
}
