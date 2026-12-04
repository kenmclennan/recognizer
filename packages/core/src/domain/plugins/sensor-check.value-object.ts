import type { CheckLanguages } from "../sensing/check-languages.value-object.js";
import type { DocumentParser } from "./document-validators.port.js";
import type { ProgramRun, ProgramRunOptions } from "./programs.port.js";

export interface SensorGap {
  readonly code: string;
  readonly suite: string | null;
  readonly line: string;
  readonly output?: string;
}

export type SensorNote = SensorGap;

export interface ReadinessWork {
  readonly unit: string;
  readonly to_perform: number;
  readonly reusable: number;
}

export interface SensorReport {
  readonly name: string;
  readonly ready: boolean;
  readonly checked: boolean;
  readonly gaps: SensorGap[];
  readonly notes: SensorNote[];
  readonly work?: ReadinessWork;
}

export interface CheckOptions {
  readonly run?: boolean;
  readonly work?: boolean;
  readonly modules?: string;
  readonly suites?: string;
  readonly languages?: CheckLanguages;
}

export interface CheckableSensor {
  readonly name: string;
  readonly command: readonly string[];
  readonly manifest?: readonly string[];
}

export type CheckRunner = (
  words: readonly string[],
  options: ProgramRunOptions,
) => ProgramRun;

export const CHECK_TIMEOUT_MS = 600_000;

export class SensorAnswer {
  private constructor(
    readonly gaps: SensorGap[],
    readonly notes: SensorNote[],
    readonly work: ReadinessWork | undefined,
  ) {}

  static read(stdout: string, parse: DocumentParser): SensorAnswer | null {
    const last = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .pop();

    if (last === undefined) {
      return null;
    }

    const read = parse(last);

    if (!read.parsed) {
      return null;
    }

    const document = (read.document ?? {}) as {
      readonly gaps?: unknown;
      readonly notes?: unknown;
      readonly work?: unknown;
    };

    if (typeof document !== "object") {
      return null;
    }

    const gaps = SensorAnswer.entries(document.gaps);
    const notes =
      document.notes === undefined ? [] : SensorAnswer.entries(document.notes);

    return gaps === null || notes === null
      ? null
      : new SensorAnswer(gaps, notes, SensorAnswer.workOf(document.work));
  }

  private static isSensorGap(value: unknown): value is SensorGap {
    if (typeof value !== "object" || value === null) {
      return false;
    }

    const gap = value as Record<string, unknown>;

    return (
      typeof gap.code === "string" &&
      typeof gap.line === "string" &&
      (gap.suite === null || typeof gap.suite === "string") &&
      (gap.output === undefined || typeof gap.output === "string")
    );
  }

  private static entries(value: unknown): SensorGap[] | null {
    return Array.isArray(value) && value.every(SensorAnswer.isSensorGap)
      ? value.map(({ code, suite, line, output }) => ({
          code,
          suite,
          line,
          ...(output === undefined ? {} : { output }),
        }))
      : null;
  }

  private static isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
  }

  private static workOf(value: unknown): ReadinessWork | undefined {
    if (typeof value !== "object" || value === null) {
      return undefined;
    }

    const work = value as Record<string, unknown>;

    return typeof work.unit === "string" &&
      work.unit !== "" &&
      SensorAnswer.isCount(work.to_perform) &&
      SensorAnswer.isCount(work.reusable)
      ? {
          unit: work.unit,
          to_perform: work.to_perform,
          reusable: work.reusable,
        }
      : undefined;
  }
}
