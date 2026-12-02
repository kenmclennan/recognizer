import type { Finding } from "../finding.js";
import { InvalidRequest } from "../invalid-request.js";
import type { Violation } from "../violation.js";
import { identityKey, identityOfViolationId } from "./baseline.js";
import type { BaselineEntry } from "./baseline-repository.js";
import { rankByKeys } from "./rank-by-keys.js";

export interface GrownViolation {
  violation: Violation;
  grown: boolean;
}

export type ReportedViolation =
  | { type: "violation"; value: GrownViolation }
  | { type: "other"; value: Finding };

export type BaselineAction = "none" | "initialised" | "shrunk";

export interface BaselineFlags {
  baseline: string | undefined;
  update: boolean;
  init: boolean;
}

function reportedModules(value: ReportedViolation): string[] {
  if (value.type === "violation") {
    const { violation } = value.value;

    return [violation.file, ...violation.dependencies.map((one) => one.to)];
  }

  return [
    ...value.value.files,
    ...(value.value.dependencies ?? []).flatMap((edge) => [edge.from, edge.to]),
  ];
}

function entryModules(entry: BaselineEntry): string[] {
  const identity = "id" in entry ? identityOfViolationId(entry.id) : entry;

  return identity === null ? [] : [identity.from, identity.to];
}

function touches(named: ReadonlySet<string>, names: string[]): boolean {
  return names.some((name) => named.has(name));
}

export class Candidate {
  readonly entries: BaselineEntry[];
  readonly keys: string[];
  readonly value: ReportedViolation;

  constructor(fields: {
    entries: BaselineEntry[];
    keys: string[];
    value: ReportedViolation;
  }) {
    this.entries = fields.entries;
    this.keys = fields.keys;
    this.value = fields.value;
  }

  reportedAmong(fresh: ReadonlySet<string>, grown: boolean): ReportedViolation {
    if (this.value.type === "other") {
      return this.value;
    }

    const { violation } = this.value.value;

    return {
      type: "violation",
      value: {
        violation: violation.narrowedTo((_, index) =>
          fresh.has(this.keys[index] as string),
        ),
        grown,
      },
    };
  }

  static baselineOf(candidates: readonly Candidate[]): BaselineEntry[] {
    const written = new Map<string, BaselineEntry>();

    for (const one of candidates) {
      for (const [index, entry] of one.entries.entries()) {
        written.set(one.keys[index] as string, entry);
      }
    }

    return [...written.values()];
  }
}

export class Ranked {
  readonly violations: ReportedViolation[];
  readonly new: ReportedViolation[];
  readonly fixed: BaselineEntry[];

  constructor(fields: {
    violations: ReportedViolation[];
    new: ReportedViolation[];
    fixed: BaselineEntry[];
  }) {
    this.violations = fields.violations;
    this.new = fields.new;
    this.fixed = fields.fixed;
  }

  static of(
    candidates: readonly Candidate[],
    baseline: BaselineEntry[] | null,
  ): Ranked {
    const ranking = rankByKeys([...candidates], baseline);

    return new Ranked({
      violations: candidates.map((one) => one.value),
      new: ranking.new.map(({ candidate, fresh, grown }) =>
        candidate.reportedAmong(fresh, grown),
      ),
      fixed: ranking.fixed,
    });
  }

  withoutFixedKeys(hidden: ReadonlySet<string>): Ranked {
    return new Ranked({
      violations: this.violations,
      new: this.new,
      fixed: this.fixed.filter((entry) => !hidden.has(identityKey(entry))),
    });
  }

  narrowedTo(named: ReadonlySet<string>): Ranked {
    return new Ranked({
      violations: this.violations.filter((one) =>
        touches(named, reportedModules(one)),
      ),
      new: this.new.filter((one) => touches(named, reportedModules(one))),
      fixed: this.fixed.filter((one) => touches(named, entryModules(one))),
    });
  }

  shrinks(): boolean {
    return this.new.length === 0 && this.fixed.length > 0;
  }

  baselineAfterShrink(baseline: BaselineEntry[] | null): BaselineEntry[] {
    const fixedKeys = new Set(this.fixed.map(identityKey));

    return (baseline ?? []).filter(
      (entry) => !fixedKeys.has(identityKey(entry)),
    );
  }
}

export class BaselineReport {
  readonly path: string;
  readonly present: boolean;
  readonly action: BaselineAction;

  constructor(path: string, present: boolean, action: BaselineAction = "none") {
    this.path = path;
    this.present = present;
    this.action = action;
  }

  static beforeSettling(
    path: string,
    present: boolean,
    flags: BaselineFlags,
  ): BaselineReport {
    if (flags.init && present) {
      throw new InvalidRequest([`baseline already exists: ${path}`]);
    }

    if (flags.update && !present) {
      throw new InvalidRequest([`baseline does not exist: ${path}`]);
    }

    return new BaselineReport(path, present);
  }

  after(flags: BaselineFlags, ranked: Ranked): BaselineReport {
    if (flags.init) {
      return new BaselineReport(this.path, this.present, "initialised");
    }

    if (flags.update && ranked.shrinks()) {
      return new BaselineReport(this.path, this.present, "shrunk");
    }

    return new BaselineReport(this.path, this.present, "none");
  }
}
