import type { SampleCommit, SampleRepositories } from "../../src/index.js";

export class FakeSampleRepositories implements SampleRepositories {
  readonly heads = new Map<string, string>();
  failingStep: string | null = null;

  head(repository: string): string | null {
    return this.heads.get(repository) ?? null;
  }

  commitSample(repository: string): SampleCommit {
    if (this.failingStep !== null) {
      return { made: false, failedStep: this.failingStep };
    }

    const commit = (this.heads.size + 1).toString(16).padStart(40, "0");

    this.heads.set(repository, commit);

    return { made: true, commit };
  }
}
