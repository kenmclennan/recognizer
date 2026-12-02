import type { CommitFile } from "./commit-file.value-object.js";
import type { CommitId } from "./commit-id.value-object.js";
import type { RepositoryRoot } from "./repository-root.value-object.js";

export interface NameStatusEntry {
  readonly status: "A" | "M" | "D" | "T" | "R";
  readonly path: string;
  readonly from?: string;
}

export interface WorkingTreeEntry {
  readonly code: string;
  readonly path: string;
}

export type GitText = { ok: true; text: string } | { ok: false; error: string };

export interface Git {
  commit(root: RepositoryRoot): string | null;
  dirty(root: RepositoryRoot): boolean;
  dirtyPaths(root: RepositoryRoot): readonly string[] | null;
  resolveRef(root: RepositoryRoot, ref: string): string | null;
  isAncestor(
    root: RepositoryRoot,
    ancestor: string,
    descendant: string,
  ): boolean;
  renamesSince(
    root: RepositoryRoot,
    commit: CommitId,
  ): ReadonlyMap<string, string>;
  nameStatus(
    root: RepositoryRoot,
    base: string,
    head: string,
  ): readonly NameStatusEntry[] | null;
  userName(root: RepositoryRoot): string | null;
  showText(
    root: RepositoryRoot,
    file: CommitFile,
    limit: number,
  ): Promise<string | null>;
  archive(
    root: RepositoryRoot,
    commit: CommitId,
    paths: readonly string[],
    target: string,
  ): Promise<boolean>;
  branch(root: RepositoryRoot): string | null;
  insideWorkTree(root: RepositoryRoot): boolean;
  defaultRef(root: RepositoryRoot): string | null;
  history(root: RepositoryRoot, limit: number): Promise<GitText>;
  branches(root: RepositoryRoot, limit: number): Promise<GitText>;
  branchCount(root: RepositoryRoot): Promise<number | null>;
  mergeBase(root: RepositoryRoot, a: string, b: string): Promise<string | null>;
  aheadBehind(
    root: RepositoryRoot,
    base: string,
    head: string,
  ): Promise<{ behind: number; ahead: number } | null>;
  diffRefs(
    root: RepositoryRoot,
    base: string,
    head: string,
  ): Promise<readonly NameStatusEntry[] | null>;
  commitDetail(root: RepositoryRoot, ref: string): Promise<string | null>;
  tipSummary(root: RepositoryRoot, ref: string): Promise<string | null>;
  stateSnapshot(root: RepositoryRoot): Promise<string | null>;
  workingTree(
    root: RepositoryRoot,
  ): Promise<readonly WorkingTreeEntry[] | null>;
}
