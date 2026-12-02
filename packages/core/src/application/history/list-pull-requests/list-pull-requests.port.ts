import type { GhStatus } from "../../../domain/history/forge-reply.value-object.js";
import type { PullRequestRow } from "../../../domain/history/pull-requests.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface PullRequestsReply {
  readonly status: GhStatus;
  readonly detail: string;
  readonly rows: PullRequestRow[];
  readonly skipped: number;
}

export interface ListPullRequests {
  execute(root: RepositoryRoot): Promise<PullRequestsReply>;
}
