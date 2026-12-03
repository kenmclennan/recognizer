import type { SuiteTicks } from "../../../domain/configuration/remembered-scan-ticks.value-object.js";
import type { ScanTicksRepository } from "../../../domain/configuration/scan-ticks.repository.js";

export interface StoredScanTicks {
  describe: boolean;
  ticked: string[];
  onlyView: boolean;
  remembered: boolean;
  suites: Record<string, SuiteTicks>;
  folds: string[];
}

export interface ScanTicksWrite {
  describe: boolean;
  ticked: string[];
  onlyView: boolean;
  suites?: Record<string, SuiteTicks> | null;
  folds?: string[] | null;
}

const NONE: StoredScanTicks = {
  describe: false,
  ticked: [],
  onlyView: false,
  remembered: false,
  suites: {},
  folds: [],
};

export class HeldScanTicksService {
  constructor(private readonly repository: ScanTicksRepository) {}

  readScanTicks(folder: string): StoredScanTicks {
    const stored = this.repository.load().of(folder);

    if (stored === null) {
      return NONE;
    }

    return {
      describe: stored.describe,
      ticked: stored.ticked,
      onlyView: stored.only_view,
      remembered: true,
      suites: stored.suites,
      folds: stored.folds,
    };
  }

  writeScanTicks(folder: string, ticks: ScanTicksWrite): void {
    this.repository.store(
      this.repository.load().with(folder, {
        describe: ticks.describe,
        ticked: ticks.ticked,
        only_view: ticks.onlyView,
        suites: ticks.suites ?? {},
        folds: ticks.folds ?? [],
      }),
    );
  }
}
