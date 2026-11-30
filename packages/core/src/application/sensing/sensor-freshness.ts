import type { Repository } from "../../domain/repository.js";
import type { Measured } from "../../domain/scan-plan.js";
import { buildFreshness, type Freshness } from "./freshness.js";

export type SensorFreshness =
  | { kind: "never-run" }
  | { kind: "known"; outOfDate: string[]; missing: string[] };

export type FreshnessScope = {
  modules: string[];
  hashes: ReadonlyMap<string, string>;
  withFunctions: ReadonlySet<string>;
  freshness: Freshness;
  scanned: boolean;
  edited: ReadonlySet<string>;
  added: ReadonlySet<string>;
};

export function modulesWithFunctions(repository: Repository): Set<string> {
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

export function freshnessScope(
  modules: string[],
  repository: Repository,
  freshness: Freshness,
  edited: Iterable<string> = [],
  added: Iterable<string> = [],
): FreshnessScope {
  const hashes = repository.scannedHashes();

  return {
    modules,
    hashes,
    withFunctions: modulesWithFunctions(repository),
    freshness,
    scanned: hashes.size > 0,
    edited: new Set(edited),
    added: new Set(added),
  };
}

export function sensorFreshness(
  scope: FreshnessScope,
  measured: Measured | null,
  scoped: boolean,
): SensorFreshness {
  const { freshness, hashes, modules, withFunctions, edited, scanned } = scope;
  const added = addedInScope(scope);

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

export function addedInScope(scope: FreshnessScope): string[] {
  return [...scope.added].filter((id) => !scope.hashes.has(id)).sort();
}

export function sensorStale(
  scope: FreshnessScope,
  measured: Measured | null,
  scoped: boolean,
): boolean {
  const result = sensorFreshness(scope, measured, scoped);

  if (result.kind === "never-run") {
    return false;
  }

  return (
    (measured !== null && !scope.freshness.valid(measured)) ||
    result.outOfDate.length > 0 ||
    result.missing.length > 0
  );
}

export function storedSensorStale(
  structure: Repository,
  currentTests: string | null,
  measured: Measured,
  scoped: boolean,
  edited: readonly string[] = [],
): boolean {
  return sensorStale(
    freshnessScope(
      [...structure.scannedHashes().keys()],
      structure,
      buildFreshness(structure, currentTests),
      edited,
    ),
    measured,
    scoped,
  );
}

export function structureScanned(structure: Repository): boolean {
  return structure.scannedHashes().size > 0;
}

export function staleModules(
  modules: readonly string[],
  measured: Measured,
  freshness: Freshness,
): Set<string> {
  if (!freshness.valid(measured)) {
    return new Set(modules);
  }

  return new Set(modules.filter((id) => !freshness.current(measured, id)));
}

export function gapOf(result: SensorFreshness, modules: string[]): string[] {
  if (result.kind === "never-run") {
    return [...modules];
  }

  const wanted = new Set([...result.outOfDate, ...result.missing]);

  return modules.filter((id) => wanted.has(id));
}
