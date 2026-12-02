export class ScanFailure {
  readonly ok = false as const;

  private constructor(readonly reason: string) {}

  static of(reason: string): ScanFailure {
    return new ScanFailure(reason);
  }

  static notACommit(ref: string): ScanFailure {
    return new ScanFailure(`not a commit in this repository: ${ref}`);
  }
}
