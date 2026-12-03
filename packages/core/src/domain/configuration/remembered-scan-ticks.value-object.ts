export interface SuiteTicks {
  readonly ticked: string[];
  readonly known: string[];
}

export interface StoredTicks {
  readonly describe: boolean;
  readonly ticked: string[];
  readonly only_view: boolean;
  readonly suites: Record<string, SuiteTicks>;
  readonly folds: string[];
}

export interface StoredScanTicks {
  readonly describe: boolean;
  readonly ticked: string[];
  readonly onlyView: boolean;
  readonly remembered: boolean;
  readonly suites: Record<string, SuiteTicks>;
  readonly folds: string[];
}

export interface ScanTicksWrite {
  readonly describe: boolean;
  readonly ticked: string[];
  readonly onlyView: boolean;
  readonly suites?: Record<string, SuiteTicks> | null;
  readonly folds?: string[] | null;
}

export class RememberedScanTicks {
  private constructor(
    private readonly byFolder: ReadonlyMap<string, StoredTicks>,
  ) {}

  static empty(): RememberedScanTicks {
    return new RememberedScanTicks(new Map());
  }

  static fromJson(value: unknown): RememberedScanTicks | null {
    const shape = new RememberedScanTicksShape();

    if (!shape.isRecord(value)) {
      return null;
    }

    const byFolder = new Map<string, StoredTicks>();

    for (const [folder, entry] of Object.entries(value)) {
      const ticks = shape.entry(entry);

      if (ticks === null) {
        return null;
      }

      byFolder.set(folder, ticks);
    }

    return new RememberedScanTicks(byFolder);
  }

  of(folder: string): StoredTicks | null {
    return this.byFolder.get(folder) ?? null;
  }

  heldFor(folder: string): StoredScanTicks {
    const stored = this.of(folder);

    if (stored === null) {
      return {
        describe: false,
        ticked: [],
        onlyView: false,
        remembered: false,
        suites: {},
        folds: [],
      };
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

  remembering(folder: string, ticks: ScanTicksWrite): RememberedScanTicks {
    return this.with(folder, {
      describe: ticks.describe,
      ticked: ticks.ticked,
      only_view: ticks.onlyView,
      suites: ticks.suites ?? {},
      folds: ticks.folds ?? [],
    });
  }

  with(folder: string, ticks: StoredTicks): RememberedScanTicks {
    const byFolder = new Map(this.byFolder);

    byFolder.set(folder, ticks);

    return new RememberedScanTicks(byFolder);
  }

  json(): Record<string, StoredTicks> {
    const sorted: Record<string, StoredTicks> = {};

    for (const folder of [...this.byFolder.keys()].sort()) {
      const ticks = this.byFolder.get(folder);

      if (ticks !== undefined) {
        sorted[folder] = ticks;
      }
    }

    return sorted;
  }
}

class RememberedScanTicksShape {
  isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  entry(value: unknown): StoredTicks | null {
    if (!this.isRecord(value)) {
      return null;
    }

    const onlyView = value.only_view ?? false;
    const folds = value.folds ?? [];
    const suites = this.suites(value.suites);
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
      describe: value.describe,
      ticked: sensors === false ? [] : value.ticked,
      only_view: onlyView,
      suites,
      folds,
    };
  }

  private isStrings(value: unknown): value is string[] {
    return (
      Array.isArray(value) && value.every((entry) => typeof entry === "string")
    );
  }

  private suites(value: unknown): Record<string, SuiteTicks> | null {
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
}
