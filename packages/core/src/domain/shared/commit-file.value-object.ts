import type { CommitId } from "./commit-id.value-object.js";

export class CommitFile {
  private constructor(
    readonly commit: CommitId,
    readonly relativePath: string,
  ) {}

  static of(commit: CommitId, relativePath: string): CommitFile {
    return new CommitFile(commit, relativePath);
  }

  toString(): string {
    return `${this.commit.value}:${this.relativePath}`;
  }
}
