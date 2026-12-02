import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface BeginGitWatch {
  execute(window: string, root: RepositoryRoot): Promise<void>;
}
