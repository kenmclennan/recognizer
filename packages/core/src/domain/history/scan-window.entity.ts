import type { GitSettle } from "./git-settle.value-object.js";
import {
  NO_CHANGES,
  ScanBaseline,
  type ScanChanges,
  type ScanOrigin,
  type ScanRecord,
} from "./scan-baseline.entity.js";

export class ScanWindow {
  private constructor(
    readonly origin: ScanOrigin | null,
    readonly baseline: ScanBaseline | null,
    readonly published: ScanChanges,
    readonly settle: GitSettle<string | null> | null,
  ) {}

  static empty(): ScanWindow {
    return new ScanWindow(null, null, NO_CHANGES, null);
  }

  isSeeded(): boolean {
    return this.baseline !== null || this.origin !== null;
  }

  withOrigin(origin: ScanOrigin): ScanWindow {
    return new ScanWindow(origin, this.baseline, this.published, this.settle);
  }

  withoutOrigin(): ScanWindow {
    return new ScanWindow(null, this.baseline, this.published, this.settle);
  }

  baselineOf(scans: readonly ScanRecord[]): ScanBaseline {
    if (this.origin === null) {
      throw new Error("no scan is waiting to be adopted");
    }

    return new ScanBaseline(scans, this.origin);
  }

  adopting(baseline: ScanBaseline): ScanWindow {
    return new ScanWindow(null, baseline, NO_CHANGES, this.settle);
  }

  publishing(changes: ScanChanges): ScanWindow {
    return new ScanWindow(this.origin, this.baseline, changes, this.settle);
  }

  watching(settle: GitSettle<string | null> | null): ScanWindow {
    return new ScanWindow(this.origin, this.baseline, this.published, settle);
  }
}
