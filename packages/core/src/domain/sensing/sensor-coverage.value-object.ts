import type { Repository } from "../repository.js";
import type { Measured } from "../run/scan-plan.value-object.js";
import type { Staleness } from "./staleness.value-object.js";

export class SensorCoverage {
  private readonly hashes: ReadonlyMap<string, string>;
  private readonly withFunctions: ReadonlySet<string>;
  private readonly added: ReadonlySet<string>;

  constructor(
    repository: Repository,
    private readonly modules: readonly string[],
    added: Iterable<string> = [],
  ) {
    this.hashes = repository.scannedHashes();
    this.withFunctions = this.modulesWithFunctions(repository);
    this.added = new Set(added);
  }

  functionModules(): string[] {
    return [...this.withFunctions].sort();
  }

  scanned(): boolean {
    return this.hashes.size > 0;
  }

  addedModules(): string[] {
    return [...this.added].filter((id) => !this.hashes.has(id)).sort();
  }

  neverRun(measured: Measured | null): boolean {
    return measured === null && !this.scanned();
  }

  gap(
    measured: Measured | null,
    staleness: Staleness,
    scoped: boolean,
  ): string[] {
    const added = this.addedModules();
    const all = [...this.modules, ...added];

    if (measured === null) {
      if (!this.scanned()) {
        return all;
      }

      const wanted = new Set([
        ...this.modules.filter((id) => this.hashes.has(id)),
        ...added,
      ]);

      return all.filter((id) => wanted.has(id));
    }

    if (!staleness.valid(measured)) {
      return all;
    }

    const wanted = new Set([
      ...this.modules.filter((id) =>
        this.needed(measured, staleness, id, scoped),
      ),
      ...added.filter((id) => measured.inputs?.[id] === undefined),
    ]);

    return all.filter((id) => wanted.has(id));
  }

  private needed(
    measured: Measured,
    staleness: Staleness,
    id: string,
    scoped: boolean,
  ): boolean {
    if (!this.hashes.has(id)) {
      return false;
    }

    if (measured.inputs?.[id] !== undefined) {
      return !staleness.current(measured, id);
    }

    return scoped && this.withFunctions.has(id);
  }

  private modulesWithFunctions(repository: Repository): Set<string> {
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
}
