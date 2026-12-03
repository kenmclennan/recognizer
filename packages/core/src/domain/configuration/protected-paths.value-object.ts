import { RepositoryRoot } from "../shared/repository-root.value-object.js";

export class ProtectedPaths {
  private constructor(
    private readonly closedGlobs: readonly string[],
    private readonly reopenedGlobs: readonly string[],
  ) {}

  static recognizer(): ProtectedPaths {
    return new ProtectedPaths(
      [`**/${RepositoryRoot.FOLDER}/**`],
      [`**/${RepositoryRoot.FOLDER}/config.yaml`],
    );
  }

  closed(): readonly string[] {
    return this.closedGlobs;
  }

  reopened(): readonly string[] {
    return this.reopenedGlobs;
  }
}
