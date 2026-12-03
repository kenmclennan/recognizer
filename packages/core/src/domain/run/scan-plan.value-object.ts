export type SuiteRef = { readonly name: string; readonly language: string };

export type ScanIntent = {
  readonly describe: boolean;
  readonly describeAll: boolean;
  readonly sense: readonly string[];
  readonly modules: readonly string[] | null;
  readonly suites?: Readonly<Record<string, string[]>>;
};

export type SensorRow = {
  readonly name: string;
  readonly display: string;
  readonly runsTests: boolean;
  readonly scoped: boolean;
  readonly registered: boolean;
  readonly suites?: readonly SuiteRef[];
};

export type PlanRow = Pick<SensorRow, "name" | "runsTests" | "suites"> & {
  readonly display?: string;
  readonly scoped?: boolean;
  readonly registered?: boolean;
};

export type LineKind = "current" | "out-of-date" | "missing" | "unknown";

export type Measured = {
  readonly inputs?: Readonly<Record<string, string>>;
  readonly tests?: string;
};

export class TickedPhases {
  constructor(
    readonly describe: boolean,
    readonly sense: readonly string[],
    readonly suites: Readonly<Record<string, string[]>>,
    readonly dropped: readonly string[],
  ) {}

  suitesFor(sense: readonly string[]): Record<string, string[]> | undefined {
    const sensed = Object.fromEntries(
      Object.entries(this.suites).filter(
        ([name, names]) => sense.includes(name) && names.length > 0,
      ),
    );

    return Object.keys(sensed).length > 0 ? sensed : undefined;
  }
}
