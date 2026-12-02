import {
  Baseline,
  BaselineDigest,
  type BaselineEntry,
  type BaselineRepository,
  RepositoryRoot,
} from "../../src/index.js";

export class FakeBaselineRepository implements BaselineRepository {
  readonly baselines = new Map<string, readonly BaselineEntry[]>();
  textHash = "";
  unreadable: Error | null = null;

  static locationOf(root: string): string {
    return `${root}/${RepositoryRoot.FOLDER}/baselines/violations.json`;
  }

  digest(): BaselineDigest {
    return BaselineDigest.of(this.textHash);
  }

  load(root: RepositoryRoot): Baseline {
    if (this.unreadable !== null) {
      throw this.unreadable;
    }

    const entries = this.baselines.get(root.value);
    const location = FakeBaselineRepository.locationOf(root.value);

    return entries === undefined
      ? Baseline.absent(location)
      : Baseline.stored(location, entries);
  }

  save(root: RepositoryRoot, baseline: Baseline): void {
    this.baselines.set(root.value, baseline.entries);
  }
}
