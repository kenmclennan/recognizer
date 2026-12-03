type EstimateEntry = {
  readonly name: string;
  readonly outcome: string;
  readonly duration_ms: number;
  readonly incomplete?: true;
  readonly modules?: number;
  readonly fixed_ms?: number;
  readonly work?: { unit: string; performed: number };
  readonly suites?: readonly { name: string; duration_ms: number }[];
};

type EstimateRecord = {
  readonly kind: string;
  readonly outcome: string;
  readonly phases?: readonly {
    phase: string;
    entries: EstimateEntry[];
    duration_ms?: number;
  }[];
};

export type NamedRunRecord = {
  readonly name: string;
  readonly record: EstimateRecord;
};

const DESCRIBE_KEY = "describe";

export type SenseSample = {
  readonly durationMs: number;
  readonly modules: number;
  readonly fixedMs: number | undefined;
  readonly work?: { unit: string; performed: number } | undefined;
  readonly suites?: readonly { name: string; durationMs: number }[] | undefined;
};

export type PlannedWork = {
  readonly unit: string;
  readonly to_perform: number;
};

export type DescribeSample = { readonly ms: number; readonly entries: number };

export type ScanHistory = {
  readonly describe: readonly DescribeSample[];
  readonly sense: Readonly<Record<string, SenseSample[]>>;
  readonly lastRun: string | null;
};

export type PartSpec = {
  readonly key: string;
  readonly name: string;
  readonly runsTests: boolean;
  readonly scoped: boolean;
  readonly workVerb: string | null;
};

export type EstimatePart = {
  readonly key: string;
  readonly name: string;
  readonly ms: number | null;
  readonly basis: string | null;
};

export type PlannedIntent = {
  readonly describe: boolean;
  readonly sense: readonly string[];
};

export type EstimateRequest = {
  readonly intent: PlannedIntent;
  readonly planWork: Readonly<Record<string, number>>;
  readonly parts: readonly PartSpec[];
  readonly work: Readonly<Record<string, PlannedWork>>;
};

export type EstimateAnswer = {
  readonly lastRun: string | null;
  readonly describeRateMs: number | null;
  readonly parts: readonly EstimatePart[];
};

const RECENT = 5;

const NOTHING_TO_MEASURE = "nothing to measure; the fixed run only";

export class Estimate {
  private constructor(readonly history: ScanHistory) {}

  static of(history: ScanHistory): Estimate {
    return new Estimate(history);
  }

  private median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2 === 1
      ? (sorted[middle] as number)
      : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
  }

  private plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
  }

  static fromRecords(files: readonly NamedRunRecord[]): Estimate {
    const describe: DescribeSample[] = [];
    const sense: Record<string, SenseSample[]> = {};
    let lastRun: string | null = null;

    for (const { name, record } of files) {
      if (
        record.kind !== "scan" ||
        record.outcome === "running" ||
        record.outcome === "stopped"
      ) {
        continue;
      }

      lastRun ??= name;

      for (const phase of record.phases ?? []) {
        const usable = phase.entries.filter(
          (entry) => entry.outcome === "ok" && entry.incomplete !== true,
        );

        if (phase.phase === "describe") {
          if (
            describe.length < RECENT &&
            phase.duration_ms !== undefined &&
            usable.length > 0
          ) {
            describe.push({
              ms: phase.duration_ms,
              entries: usable.length,
            });
          }

          continue;
        }

        if (phase.phase !== "sense") {
          continue;
        }

        for (const entry of usable) {
          if (entry.modules === undefined || entry.modules === 0) {
            continue;
          }

          const samples = sense[entry.name] ?? [];

          sense[entry.name] = samples;
          samples.push({
            durationMs: entry.duration_ms,
            modules: entry.modules,
            fixedMs: entry.fixed_ms,
            ...(entry.work === undefined ? {} : { work: entry.work }),
            ...(entry.suites === undefined
              ? {}
              : {
                  suites: entry.suites.map((one) => ({
                    name: one.name,
                    durationMs: one.duration_ms,
                  })),
                }),
          });
        }
      }
    }

    return new Estimate({ describe, sense, lastRun });
  }

  describeRateMs(): number | null {
    const { history } = this;
    const entries = history.describe.reduce(
      (total, one) => total + one.entries,
      0,
    );

    return entries === 0
      ? null
      : history.describe.reduce((total, one) => total + one.ms, 0) / entries;
  }

  private secondsText(ms: number): string {
    const seconds = ms / 1000;

    return seconds >= 10
      ? String(Math.round(seconds))
      : String(Math.round(seconds * 10) / 10);
  }

  private workFigure(
    samples: SenseSample[],
    work: PlannedWork | null,
  ): { ms: number; basis: string } | null {
    const fixedFrom = samples.find((one) => one.fixedMs !== undefined);

    if (work === null || fixedFrom === undefined) {
      return null;
    }

    const fixed = fixedFrom.fixedMs as number;

    if (work.to_perform === 0) {
      return { ms: fixed, basis: NOTHING_TO_MEASURE };
    }

    const rates = samples
      .filter(
        (one) =>
          one.fixedMs !== undefined &&
          one.work !== undefined &&
          one.work.unit === work.unit &&
          one.work.performed > 0,
      )
      .slice(0, RECENT)
      .map(
        (one) =>
          Math.max(0, one.durationMs - (one.fixedMs as number)) /
          (one.work as { performed: number }).performed,
      );

    if (rates.length === 0) {
      return null;
    }

    return {
      ms: fixed + work.to_perform * this.median(rates),
      basis: `${this.plural(work.to_perform, "function")} at recent pace`,
    };
  }

  private senseFigure(
    samples: SenseSample[],
    spec: PartSpec,
    n: number,
    work: PlannedWork | null,
  ): { ms: number; basis: string } | null {
    if (spec.workVerb !== null || work !== null) {
      return this.workFigure(samples, work);
    }

    const recent = samples
      .filter((one) => !spec.runsTests || one.fixedMs !== undefined)
      .slice(0, RECENT);
    const newest = recent[0];

    if (newest === undefined) {
      return null;
    }

    const fixed = spec.runsTests ? (newest.fixedMs as number) : 0;
    const rate = this.median(
      recent.map(
        (one) =>
          Math.max(
            0,
            one.durationMs - (spec.runsTests ? (one.fixedMs as number) : 0),
          ) / one.modules,
      ),
    );
    const basis =
      spec.runsTests && !spec.scoped
        ? `${this.plural(n, "file")}, last run's pace`
        : `${this.plural(n, "file")} at recent pace`;

    return { ms: fixed + n * rate, basis };
  }

  parts(
    planned: { intent: PlannedIntent; work: Record<string, number> },
    rows: readonly PartSpec[],
    work: Readonly<Record<string, PlannedWork>> = {},
  ): EstimatePart[] {
    const { history } = this;
    const parts: EstimatePart[] = [];

    for (const spec of rows) {
      const { key, name } = spec;

      const n = planned.work[key] ?? 0;
      const ticked =
        key === DESCRIBE_KEY
          ? planned.intent.describe
          : planned.intent.sense.includes(key);

      if (!ticked || n === 0) {
        continue;
      }

      if (key === DESCRIBE_KEY) {
        const rate = this.describeRateMs();

        parts.push(
          rate === null
            ? { key, name, ms: null, basis: null }
            : {
                key,
                name,
                ms: rate * n,
                basis: `${this.plural(n, "file")} × ${this.secondsText(rate)} s`,
              },
        );

        continue;
      }

      const figure = this.senseFigure(
        history.sense[key] ?? [],
        spec,
        n,
        work[key] ?? null,
      );

      const plannedWork = work[key] ?? null;

      if (figure !== null) {
        parts.push({ key, name, ms: figure.ms, basis: figure.basis });
      } else if (
        spec.workVerb !== null &&
        plannedWork !== null &&
        plannedWork.to_perform > 0
      ) {
        parts.push({
          key,
          name,
          ms: null,
          basis: `${this.plural(plannedWork.to_perform, "function")} to ${spec.workVerb}, no pace yet`,
        });
      } else {
        parts.push({ key, name, ms: null, basis: null });
      }
    }

    return parts;
  }

  answer(request: EstimateRequest): EstimateAnswer {
    const { history } = this;
    const parts = this.parts(
      { intent: request.intent, work: request.planWork },
      request.parts,
      request.work,
    );

    return {
      lastRun: history.lastRun,
      describeRateMs: this.describeRateMs(),
      parts,
    };
  }
}
