import type { WindowId } from "../../../domain/history/window-id.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface GitWatchPoll {
  readonly changed: boolean;
}

export interface PollGitWatch {
  execute(window: WindowId, root: RepositoryRoot): Promise<GitWatchPoll>;
}
