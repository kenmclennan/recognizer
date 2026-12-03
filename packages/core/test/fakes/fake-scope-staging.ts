import type {
  RepositoryRoot,
  ScopeFiles,
  ScopeStaging,
} from "../../src/index.js";

export type StagedScope = {
  repository: string;
  kind: string;
  modules: string[] | undefined;
  suites: unknown | undefined;
};

export class FakeScopeStaging implements ScopeStaging {
  readonly calls: StagedScope[] = [];
  readonly staged = new Set<string>();
  removals = 0;
  private counter = 0;

  stage(
    repository: RepositoryRoot,
    kind: string,
    modules: string[] | undefined,
    suites: unknown | undefined,
  ): ScopeFiles {
    this.calls.push({ repository: repository.value, kind, modules, suites });
    this.counter += 1;

    const folder = `${repository.value}/.recognizer/cache`;
    const paths = {
      ...(modules === undefined
        ? {}
        : {
            modules: `${folder}/serve-${kind}-modules-${this.counter}.json`,
          }),
      ...(suites === undefined
        ? {}
        : { suites: `${folder}/serve-${kind}-suites-${this.counter}.json` }),
    };
    const written = Object.values(paths);

    for (const path of written) {
      this.staged.add(path);
    }

    return {
      ...paths,
      remove: () => {
        this.removals += 1;

        for (const path of written) {
          this.staged.delete(path);
        }
      },
    };
  }
}
