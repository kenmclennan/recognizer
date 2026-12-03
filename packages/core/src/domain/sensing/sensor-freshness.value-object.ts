import type { Freshness } from "../analysis/freshness.value-object.js";
import type { Repository } from "../repository.js";
import type { Measured } from "../run/scan-plan.value-object.js";

export type SensorFreshness =
  | { readonly kind: "never-run" }
  | {
      readonly kind: "known";
      readonly outOfDate: readonly string[];
      readonly missing: readonly string[];
    };

export class FreshnessScope {
  private constructor(
    readonly modules: readonly string[],
    readonly hashes: ReadonlyMap<string, string>,
    readonly withFunctions: ReadonlySet<string>,
    readonly freshness: Freshness,
    readonly scanned: boolean,
    readonly edited: ReadonlySet<string>,
    readonly added: ReadonlySet<string>,
  ) {}

  static of(
    modules: readonly string[],
    repository: Repository,
    freshness: Freshness,
    edited: Iterable<string> = [],
    added: Iterable<string> = [],
  ): FreshnessScope {
    const hashes = repository.scannedHashes();

    return new FreshnessScope(
      modules,
      hashes,
      FreshnessScope.modulesWithFunctions(repository),
      freshness,
      hashes.size > 0,
      new Set(edited),
      new Set(added),
    );
  }

  static modulesWithFunctions(repository: Repository): Set<string> {
    const ids = new Set<string>();

    for (const file of repository.files) {
      const has = file.members.some(
        (member) =>
          member.kind === "function" ||
          (member.kind === "class" && (member.methods?.length ?? 0) > 0),
      );

      if (has) {
        ids.add(file.path);
      }
    }

    return ids;
  }

  static staleModules(
    modules: readonly string[],
    measured: Measured,
    freshness: Freshness,
  ): Set<string> {
    if (!freshness.valid(measured)) {
      return new Set(modules);
    }

    return new Set(modules.filter((id) => !freshness.current(measured, id)));
  }

  static gapOf(result: SensorFreshness, modules: string[]): string[] {
    if (result.kind === "never-run") {
      return [...modules];
    }

    const wanted = new Set([...result.outOfDate, ...result.missing]);

    return modules.filter((id) => wanted.has(id));
  }

  addedModules(): string[] {
    return [...this.added].filter((id) => !this.hashes.has(id)).sort();
  }

  freshnessOf(measured: Measured | null, scoped: boolean): SensorFreshness {
    const { freshness, hashes, modules, withFunctions, edited, scanned } = this;
    const added = this.addedModules();

    if (measured === null) {
      return scanned
        ? {
            kind: "known",
            outOfDate: [...modules.filter((id) => hashes.has(id)), ...added],
            missing: [],
          }
        : { kind: "never-run" };
    }

    if (!freshness.valid(measured)) {
      return { kind: "known", outOfDate: [...modules, ...added], missing: [] };
    }

    const outOfDate: string[] = [];
    const missing: string[] = [];

    for (const id of modules) {
      if (!hashes.has(id)) {
        continue;
      }

      if (measured.inputs?.[id] !== undefined) {
        if (!freshness.current(measured, id) || edited.has(id)) {
          outOfDate.push(id);
        }
      } else if (scoped && withFunctions.has(id)) {
        missing.push(id);
      }
    }

    for (const id of added) {
      if (measured.inputs?.[id] === undefined) {
        missing.push(id);
      }
    }

    return { kind: "known", outOfDate, missing };
  }

  isStale(measured: Measured | null, scoped: boolean): boolean {
    const result = this.freshnessOf(measured, scoped);

    if (result.kind === "never-run") {
      return false;
    }

    return (
      (measured !== null && !this.freshness.valid(measured)) ||
      result.outOfDate.length > 0 ||
      result.missing.length > 0
    );
  }
}
