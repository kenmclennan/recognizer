export class GitSettle<T> {
  private static readonly LIMIT = 8;

  private constructor(
    private readonly baseline: T,
    private readonly previous: { readonly value: T } | null,
    private readonly waited: number,
    readonly settled: boolean,
  ) {}

  static from<T>(baseline: T): GitSettle<T> {
    return new GitSettle(baseline, null, 0, false);
  }

  poll(next: T): GitSettle<T> {
    const previous = this.previous;

    if (previous === null) {
      return next !== this.baseline
        ? new GitSettle(this.baseline, { value: next }, 0, false)
        : new GitSettle(this.baseline, null, this.waited, false);
    }

    const waited = this.waited + 1;

    if (next === previous.value || waited >= GitSettle.LIMIT) {
      return new GitSettle(next, null, 0, true);
    }

    return new GitSettle(this.baseline, { value: next }, waited, false);
  }
}
