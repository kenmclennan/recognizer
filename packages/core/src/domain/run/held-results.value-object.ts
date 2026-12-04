import { TestsDigest } from "../analysis/tests-digest.value-object.js";
import type { Repository } from "../repository.js";
import {
  type FreshnessView,
  Staleness,
} from "../sensing/staleness.value-object.js";
import type { ResultEntry } from "./result-set.entity.js";
import type { Measured } from "./scan-plan.value-object.js";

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

  private measured(): Measured | null {
    const held = this.latest();

    if (held === null) {
      return null;
    }

    return {
      ...(held.result.inputs === null ? {} : { inputs: held.result.inputs }),
      ...(held.result.testsDigest === null
        ? {}
        : { tests: held.result.testsDigest }),
    };
  }

  freshness(
    structure: Repository | null,
    currentTests: TestsDigest,
    edited: readonly string[] = [],
  ): FreshnessView {
    const measured = this.measured();

    if (structure === null) {
      return Staleness.unscanned(measured);
    }

    return new Staleness(structure, this.judgedBy(currentTests), edited).view(
      measured,
    );
  }

  private judgedBy(currentTests: TestsDigest): TestsDigest {
    if (currentTests.kind !== "none") {
      return currentTests;
    }

    const held = this.latest()?.result.testsDigest ?? null;

    return held === null ? currentTests : TestsDigest.of(held);
  }
}
