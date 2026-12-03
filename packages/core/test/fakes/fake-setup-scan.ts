import type {
  RepositoryRoot,
  SetupScan,
  SetupScanOutcome,
} from "../../src/index.js";

export class FakeSetupScan implements SetupScan {
  outcome: SetupScanOutcome = { ok: true };
  lines: string[] = [];
  readonly calls: string[] = [];
  onExtract: () => void = () => {};

  extract(
    root: RepositoryRoot,
    onLine: (line: string) => void,
  ): Promise<SetupScanOutcome> {
    this.calls.push(root.value);

    try {
      for (const line of this.lines) {
        onLine(line);
      }
    } catch (error) {
      return Promise.resolve({ ok: false, reason: (error as Error).message });
    }

    this.onExtract();

    return Promise.resolve(this.outcome);
  }
}
