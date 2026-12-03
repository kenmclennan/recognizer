import type { CommitId } from "../shared/commit-id.value-object.js";
import type { GitRef } from "../shared/git-ref.value-object.js";

export type StaleReasonFields =
  | { readonly kind: "merged"; readonly head: GitRef; readonly base: GitRef }
  | { readonly kind: "head-missing"; readonly head: GitRef }
  | {
      readonly kind: "pick-unresolved";
      readonly step: number;
      readonly path: string;
    };

export interface ChangeFacts {
  readonly headCommit: CommitId | null;
  readonly baseCommit: CommitId | null;
  readonly merged: boolean;
}

export class StaleReason {
  declare readonly kind: StaleReasonFields["kind"];
  declare readonly head?: GitRef;
  declare readonly base?: GitRef;
  declare readonly step?: number;
  declare readonly path?: string;

  private constructor(fields: StaleReasonFields) {
    Object.assign(this, fields);
  }

  static of(fields: StaleReasonFields): StaleReason {
    return new StaleReason(fields);
  }

  text(): string {
    switch (this.kind) {
      case "merged":
        return `head ${this.head} is merged into ${this.base}`;
      case "head-missing":
        return `head ${this.head} is not in the repository`;
      case "pick-unresolved":
        return `step ${this.step} ${this.path} no longer resolves`;
    }
  }
}
