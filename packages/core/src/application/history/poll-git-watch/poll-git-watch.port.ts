import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface GitWatchPoll {
  readonly changed: boolean;
}

export interface PollGitWatch {
  execute(window: string, root: RepositoryRoot): Promise<GitWatchPoll>;
}
