import type { FindingMember } from "../finding.entity.js";
import type { CachedUnit } from "../unit-cache.value-object.js";
import { FunctionIdentities } from "./function-identities.value-object.js";

export interface DuplicationUnitFields {
  readonly module: string;
  readonly file: string;
  readonly qualified: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly floorLines: number;
  readonly fingerprints: ReadonlySet<string>;
  readonly identity: string;
}

export class DuplicationUnit {
  readonly module: string;
  readonly file: string;
  readonly qualified: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly floorLines: number;
  readonly fingerprints: ReadonlySet<string>;
  readonly identity: string;

  constructor(fields: DuplicationUnitFields) {
    this.module = fields.module;
    this.file = fields.file;
    this.qualified = fields.qualified;
    this.startLine = fields.startLine;
    this.endLine = fields.endLine;
    this.startIndex = fields.startIndex;
    this.endIndex = fields.endIndex;
    this.floorLines = fields.floorLines;
    this.fingerprints = fields.fingerprints;
    this.identity = fields.identity;
  }

  static fromCache(module: string, cached: CachedUnit): DuplicationUnit {
    return new DuplicationUnit({
      module,
      file: module,
      qualified: cached.qualified,
      startLine: cached.startLine,
      endLine: cached.endLine,
      startIndex: cached.startIndex,
      endIndex: cached.endIndex,
      floorLines: cached.floorLines,
      fingerprints: new Set(cached.fingerprints),
      identity: "",
    });
  }

  static identified(units: readonly DuplicationUnit[]): DuplicationUnit[] {
    const identities = new FunctionIdentities(
      units.map(
        (unit) => [unit.module, unit.qualified, unit.startLine] as const,
      ),
    ).all();

    return units.map((unit, index) =>
      unit.withIdentity(identities[index] as string),
    );
  }

  withIdentity(identity: string): DuplicationUnit {
    return new DuplicationUnit({ ...this, identity });
  }

  nests(other: DuplicationUnit): boolean {
    if (this.file !== other.file) {
      return false;
    }

    return (
      (this.startIndex <= other.startIndex &&
        other.endIndex <= this.endIndex) ||
      (other.startIndex <= this.startIndex && this.endIndex <= other.endIndex)
    );
  }

  member(): FindingMember {
    return {
      file: this.module,
      name: this.qualified,
      sourceFile: this.file,
      lines: [this.startLine, this.endLine] as [number, number],
    };
  }

  cached(): CachedUnit {
    return {
      qualified: this.qualified,
      startLine: this.startLine,
      endLine: this.endLine,
      startIndex: this.startIndex,
      endIndex: this.endIndex,
      floorLines: this.floorLines,
      fingerprints: [...this.fingerprints],
    };
  }
}
