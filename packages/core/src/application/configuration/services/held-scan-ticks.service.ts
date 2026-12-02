import type {
  ScanTicksRepository,
  StoredTicks,
} from "../../../domain/configuration/scan-ticks.repository.js";

export interface SuiteTicks {
  ticked: string[];
  known: string[];
}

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

interface HeldTicks {
  stored: StoredTicks;
  sensors: boolean | null;
}

export class HeldScanTicksService {
  constructor(private readonly repository: ScanTicksRepository) {}

  private isStrings(value: unknown): value is string[] {
    return (
      Array.isArray(value) && value.every((entry) => typeof entry === "string")
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private suitesOf(value: unknown): Record<string, SuiteTicks> | null {
    if (value === undefined) {
      return {};
    }

    if (!this.isRecord(value)) {
      return null;
    }

    const suites: Record<string, SuiteTicks> = {};

    for (const [name, suite] of Object.entries(value)) {
      if (
        !this.isRecord(suite) ||
        !this.isStrings(suite.ticked) ||
        !this.isStrings(suite.known)
      ) {
        return null;
      }

      suites[name] = { ticked: suite.ticked, known: suite.known };
    }

    return suites;
  }

  private heldEntry(value: unknown): HeldTicks | null {
    if (!this.isRecord(value)) {
      return null;
    }

    const onlyView = value.only_view ?? false;
    const folds = value.folds ?? [];
    const suites = this.suitesOf(value.suites);
    const sensors = value.sensors ?? null;

    if (
      typeof value.describe !== "boolean" ||
      !this.isStrings(value.ticked) ||
      typeof onlyView !== "boolean" ||
      !this.isStrings(folds) ||
      suites === null ||
      (sensors !== null && typeof sensors !== "boolean")
    ) {
      return null;
    }

    return {
      stored: {
        describe: value.describe,
        ticked: value.ticked,
        only_view: onlyView,
        suites,
        folds,
      },
      sensors,
    };
  }

  private loadedTicks(): Record<string, HeldTicks> {
    const loaded = this.repository.load();

    if (!this.isRecord(loaded)) {
      return {};
    }

    const all: Record<string, HeldTicks> = {};

    for (const [folder, value] of Object.entries(loaded)) {
      const entry = this.heldEntry(value);

      if (entry === null) {
        return {};
      }

      all[folder] = entry;
    }

    return all;
  }

  private visibleTicked(held: HeldTicks): string[] {
    if (held.sensors === false) {
      return [];
    }

    return held.stored.ticked;
  }

  readScanTicks(folder: string): StoredScanTicks {
    const all = this.loadedTicks();

    if (!Object.hasOwn(all, folder)) {
      return NONE;
    }

    const held = all[folder];

    if (held === undefined) {
      return NONE;
    }

    const { stored } = held;

    return {
      describe: stored.describe,
      ticked: this.visibleTicked(held),
      onlyView: stored.only_view,
      remembered: true,
      suites: stored.suites,
      folds: stored.folds,
    };
  }

  writeScanTicks(folder: string, ticks: ScanTicksWrite): void {
    const all: Record<string, StoredTicks> = {};

    for (const [key, held] of Object.entries(this.loadedTicks())) {
      all[key] = {
        ...held.stored,
        ticked: this.visibleTicked(held),
      };
    }

    all[folder] = {
      describe: ticks.describe,
      ticked: ticks.ticked,
      only_view: ticks.onlyView,
      suites: ticks.suites ?? {},
      folds: ticks.folds ?? [],
    };

    const sorted: Record<string, StoredTicks> = {};

    for (const key of Object.keys(all).sort()) {
      const entry = all[key];

      if (entry !== undefined) {
        sorted[key] = entry;
      }
    }

    this.repository.store(sorted);
  }
}
