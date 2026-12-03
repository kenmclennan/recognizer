import type { DuplicationSettings } from "../duplication-settings.js";
import type { File } from "../file.js";

export interface CachedUnit {
  readonly qualified: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly floorLines: number;
  readonly fingerprints: readonly string[];
}

export interface CacheEntry {
  readonly hash: string;
  readonly grammar: string;
  readonly rule_hash: string;
  readonly min_lines: number;
  readonly min_nodes: number;
  readonly units: readonly CachedUnit[];
}

export interface CacheKey {
  readonly hash: string | undefined;
  readonly grammar: string;
  readonly ruleHash: string;
  readonly settings: DuplicationSettings;
}

export interface UnitCacheDocument {
  readonly port: string;
  readonly entries: Readonly<Record<string, CacheEntry>>;
}

export class UnitCache {
  static readonly PORT_VERSION = "4";

  private constructor(
    private readonly entries: ReadonlyMap<string, CacheEntry>,
  ) {}

  static empty(): UnitCache {
    return new UnitCache(new Map());
  }

  static of(entries: ReadonlyMap<string, CacheEntry>): UnitCache {
    return new UnitCache(new Map(entries));
  }

  static read(parsed: {
    readonly port?: unknown;
    readonly entries?: Record<string, unknown>;
  }): UnitCache {
    return new CacheDocumentShape(parsed).cache();
  }

  get size(): number {
    return this.entries.size;
  }

  reusable(file: File, key: CacheKey): CacheEntry | null {
    const entry = this.entries.get(file.path);

    if (
      entry === undefined ||
      key.hash === undefined ||
      entry.hash !== key.hash ||
      entry.grammar !== key.grammar ||
      entry.rule_hash !== key.ruleHash ||
      entry.min_lines !== key.settings.min_lines ||
      entry.min_nodes !== key.settings.min_nodes
    ) {
      return null;
    }

    return entry;
  }

  document(): UnitCacheDocument {
    return {
      port: UnitCache.PORT_VERSION,
      entries: Object.fromEntries(this.entries),
    };
  }
}

class CacheDocumentShape {
  constructor(
    private readonly parsed: {
      readonly port?: unknown;
      readonly entries?: Record<string, unknown>;
    },
  ) {}

  cache(): UnitCache {
    if (this.parsed.port !== UnitCache.PORT_VERSION) {
      return UnitCache.empty();
    }

    const entries = Object.entries(this.parsed.entries ?? {});

    if (!entries.every(([, entry]) => this.isEntry(entry))) {
      throw new Error("an entry has the wrong shape");
    }

    return UnitCache.of(new Map(entries as [string, CacheEntry][]));
  }

  private isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  private isUnit(value: unknown): value is CachedUnit {
    const unit = value as Record<string, unknown> | null;

    return (
      typeof unit === "object" &&
      unit !== null &&
      typeof unit.qualified === "string" &&
      this.isNumber(unit.startLine) &&
      this.isNumber(unit.endLine) &&
      this.isNumber(unit.startIndex) &&
      this.isNumber(unit.endIndex) &&
      this.isNumber(unit.floorLines) &&
      Array.isArray(unit.fingerprints) &&
      unit.fingerprints.every((item) => typeof item === "string")
    );
  }

  private isEntry(value: unknown): value is CacheEntry {
    const entry = value as Record<string, unknown> | null;

    return (
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.hash === "string" &&
      typeof entry.grammar === "string" &&
      typeof entry.rule_hash === "string" &&
      this.isNumber(entry.min_lines) &&
      this.isNumber(entry.min_nodes) &&
      Array.isArray(entry.units) &&
      entry.units.every((unit) => this.isUnit(unit))
    );
  }
}
