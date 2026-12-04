import {
  DescriptionLineRules,
  type DescriptionLines,
} from "./description-lines.value-object.js";

export const SCAN_KEY = "scan";

export const DESCRIBE_KEY = "describe";

export type ResultState =
  | { kind: "current"; at: number | null }
  | { kind: "out-of-date"; modules: readonly string[] }
  | { kind: "never-run" }
  | { kind: "checking" }
  | { kind: "not-measured"; reason: string }
  | { kind: "failed"; at: number | null }
  | { kind: "running"; done: number | null; total: number | null };

export type RunningResult = Extract<ResultState, { kind: "running" }>;

export type ResultSensor = {
  readonly name: string;
  readonly status: "ran" | "failed" | "off" | "stale" | "not run";
  readonly modifiedMs?: number | null;
  readonly commit?: string;
  readonly modified?: boolean;
  readonly refusal?: { at: number };
  readonly measured?: object;
};

export type ResultInput = {
  readonly scan: {
    scannedAt: number;
    changes: { files: readonly { path: string }[]; moved: unknown };
  } | null;
  readonly sensors: readonly ResultSensor[];
  readonly descriptions: { lines: DescriptionLines; scope: string[] | null };
  readonly run: {
    running: readonly string[];
    failures: Readonly<Record<string, string>>;
    ranAt: Readonly<Record<string, number>>;
  };
  readonly scanning: boolean;
  readonly describeProgress?: { entries: number; total: number } | null;
  readonly sensorProgress?: {
    name: string;
    progress?: { done: number; total: number };
  } | null;
  readonly extracting?: boolean;
  readonly freshness?: Readonly<
    Record<string, { readonly notMeasured?: string | null }>
  >;
  readonly plan?: {
    view: {
      gaps: Readonly<Record<string, readonly string[]>>;
      never: readonly string[];
    };
    settled?: boolean;
  } | null;
  readonly scansCommit?: { commit: string | null; modified: boolean };
  readonly finishedInRun?: readonly string[];
};

export class StructureChanges {
  private constructor(private readonly input: Pick<ResultInput, "scan">) {}

  static of(input: Pick<ResultInput, "scan">): StructureChanges {
    return new StructureChanges(input);
  }

  within(modules: string[], added: readonly string[] = []): string[] {
    if (this.input.scan === null) {
      return [];
    }

    const { files } = this.input.scan.changes;

    const paths = new Set(files.map(({ path }) => path));

    const known = new Set(modules);
    const extra = [...new Set(added)].filter((id) => !known.has(id)).sort();

    return [...modules.filter((id) => paths.has(id)), ...extra];
  }
}

export class ResultStates {
  private constructor(private readonly input: ResultInput) {}

  static of(input: ResultInput): ResultStates {
    return new ResultStates(input);
  }

  private failureAt(key: string): { at: number | null } | null {
    const { input } = this;
    const status = input.sensors.find((one) => one.name === key);

    if (input.run.failures[key] !== undefined) {
      return { at: input.run.ranAt[key] ?? null };
    }

    if (status?.refusal !== undefined) {
      return { at: status.modifiedMs ?? status.refusal.at ?? null };
    }

    if (status?.status === "failed") {
      return { at: status.modifiedMs ?? null };
    }

    return null;
  }

  runningState(key: string): RunningResult | null {
    const { input } = this;

    if (!input.scanning) {
      return null;
    }

    if (key === SCAN_KEY) {
      return input.extracting === true
        ? { kind: "running", done: null, total: null }
        : null;
    }

    if (!input.run.running.includes(key)) {
      return null;
    }

    if (key === DESCRIBE_KEY && input.describeProgress != null) {
      return {
        kind: "running",
        done: input.describeProgress.entries,
        total: input.describeProgress.total,
      };
    }

    const reported = input.sensorProgress;

    if (
      reported != null &&
      reported.name === key &&
      reported.progress !== undefined
    ) {
      return {
        kind: "running",
        done: reported.progress.done,
        total: reported.progress.total,
      };
    }

    return { kind: "running", done: null, total: null };
  }

  private currentAt(key: string): number | null {
    const { input } = this;
    const status = input.sensors.find((one) => one.name === key);

    return input.run.ranAt[key] ?? status?.modifiedMs ?? null;
  }

  sensorState(
    name: string,
    modules: string[],
    gaps: Map<string, readonly string[]>,
  ): ResultState {
    const { input } = this;
    const running = this.runningState(name);

    if (running !== null) {
      return running;
    }

    const failed = this.failureAt(name);

    if (failed !== null) {
      return { kind: "failed", at: failed.at };
    }

    if (input.finishedInRun?.includes(name) === true) {
      return { kind: "current", at: this.currentAt(name) };
    }

    const unknown = input.freshness?.[name]?.notMeasured ?? null;

    if (unknown !== null) {
      return { kind: "not-measured", reason: unknown };
    }

    const status = input.sensors.find((entry) => entry.name === name);
    const measured =
      status === undefined || status.status === "not run"
        ? null
        : (status.measured ?? {});

    if (input.freshness === undefined) {
      if (measured !== null) {
        return { kind: "current", at: this.currentAt(name) };
      }

      if (input.scan === null) {
        return { kind: "never-run" };
      }

      gaps.set(name, [...modules]);

      return { kind: "out-of-date", modules: [...modules] };
    }

    const answer = input.plan?.view;

    if (answer === undefined) {
      return { kind: "checking" };
    }

    if (answer.never.includes(name) === true) {
      if (input.plan?.settled === false) {
        return { kind: "checking" };
      }

      gaps.set(name, [...modules]);

      return { kind: "never-run" };
    }

    const gap = answer.gaps[name] ?? [];

    gaps.set(name, gap);

    return gap.length > 0
      ? { kind: "out-of-date", modules: gap }
      : { kind: "current", at: this.currentAt(name) };
  }

  describeState(
    modules: readonly string[],
    gaps: Map<string, readonly string[]>,
  ): ResultState {
    const { input } = this;
    const running = this.runningState(DESCRIBE_KEY);

    if (running !== null) {
      return running;
    }

    const stale = DescriptionLineRules.of(input.descriptions.lines).staleIn(
      input.descriptions.scope,
    );
    const planned = input.plan !== null && input.plan !== undefined;
    const described = DescriptionLineRules.of(
      input.descriptions.lines,
    ).describedIn(modules);

    gaps.set(DESCRIBE_KEY, stale);

    if (input.run.failures[DESCRIBE_KEY] !== undefined) {
      return { kind: "failed", at: input.run.ranAt[DESCRIBE_KEY] ?? null };
    }

    if (described === 0) {
      if (input.scan === null) {
        return { kind: "never-run" };
      }

      gaps.set(DESCRIBE_KEY, [...modules]);

      return { kind: "out-of-date", modules: [...modules] };
    }

    if (!planned) {
      return { kind: "checking" };
    }

    if (stale.length > 0) {
      return { kind: "out-of-date", modules: stale };
    }

    return {
      kind: "current",
      at:
        input.run.ranAt[DESCRIBE_KEY] ??
        (input.descriptions.lines.kind === "read"
          ? input.descriptions.lines.at
          : null),
    };
  }

  scanState(modules: string[], added: readonly string[] = []): ResultState {
    const { input } = this;
    const running = this.runningState(SCAN_KEY);

    if (running !== null) {
      return running;
    }

    if (input.scan === null) {
      return { kind: "never-run" };
    }

    const changed = StructureChanges.of(input).within(modules, added);

    return changed.length > 0
      ? { kind: "out-of-date", modules: changed }
      : { kind: "current", at: input.scan.scannedAt };
  }
}
