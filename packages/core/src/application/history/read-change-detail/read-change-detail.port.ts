import type {
  BranchTip,
  CommitDetail,
} from "../../../domain/history/commit-message.value-object.js";
import type { GhStatus } from "../../../domain/history/forge-reply.value-object.js";
import type { PullDetail } from "../../../domain/history/pull-requests.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface PullDetailReply {
  readonly status: GhStatus;
  readonly detail: string;
  readonly pull: PullDetail | null;
}

export interface ChangeDetailReply {
  readonly commit: CommitDetail | null;
  readonly tip: BranchTip | null;
  readonly pull: PullDetailReply | null;
  readonly defaultRef: string | null;
}

export interface ReadChangeDetail {
  execute(
    root: RepositoryRoot,
    kind: string,
    reference: string,
  ): Promise<ChangeDetailReply>;
}
