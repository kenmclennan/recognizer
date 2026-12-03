import { Freshness } from "../analysis/freshness.value-object.js";
import type { Repository } from "../repository.js";
import { FreshnessScope } from "../sensing/sensor-freshness.value-object.js";
import { ResultFreshness } from "./result-freshness.value-object.js";
import type { ResultEntry } from "./result-set.entity.js";

export class HeldResults {
  constructor(private readonly entries: readonly ResultEntry[]) {}

  private latest(): ResultEntry | null {
    let chosen: ResultEntry | null = null;

    for (const entry of this.entries) {
      if (
        chosen === null ||
        (entry.result.reportedAt ?? "") >= (chosen.result.reportedAt ?? "")
      ) {
        chosen = entry;
      }
    }

    return chosen;
  }

  freshness(
    structure: Repository | null,
    scoped: boolean,
    currentTests: string | null = null,
    edited: readonly string[] = [],
    added: readonly string[] = [],
  ): ResultFreshness {
    const held = this.latest();

    if (structure === null) {
      return held === null
        ? ResultFreshness.neverRun()
        : ResultFreshness.stale(Object.keys(held.result.inputs ?? {}));
    }

    const measured =
      held === null
        ? null
        : {
            ...(held.result.inputs === null
              ? {}
              : { inputs: held.result.inputs }),
            ...(held.result.testsDigest === null
              ? {}
              : { tests: held.result.testsDigest }),
          };
    const hashes = structure.scannedHashes();
    const known = FreshnessScope.of(
      [...hashes.keys()],
      structure,
      new Freshness(
        structure,
        currentTests ?? held?.result.testsDigest ?? null,
      ),
      edited,
      added,
    ).freshnessOf(measured, scoped);

    return known.kind === "never-run"
      ? ResultFreshness.neverRun()
      : ResultFreshness.known([...known.outOfDate, ...known.missing]);
  }
}
