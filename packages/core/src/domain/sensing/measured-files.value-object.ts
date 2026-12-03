import type { DocumentFreshness } from "../analysis/freshness.value-object.js";
import { PolicyCheck } from "../analysis/policy-check.value-object.js";
import type { PolicyRule } from "../analysis/policy-rule.value-object.js";
import type { Repository } from "../repository.js";

export class MeasuredFiles {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
  ) {}

  of(freshness: DocumentFreshness, narrowedByPolicy: boolean): string[] {
    const covered = narrowedByPolicy
      ? new Set(new PolicyCheck(this.repository, this.policy).keptGraph().ids)
      : null;

    return covered === null
      ? [...freshness.current]
      : freshness.current.filter((file) => covered.has(file));
  }

  inputs(): Record<string, string> {
    const inputs: Record<string, string> = {};
    const hashes = this.repository.scannedHashes();

    for (const file of this.repository.files) {
      const hash = hashes.get(file.path);

      if (hash !== undefined) {
        inputs[file.path] = hash;
      }
    }

    return Object.fromEntries(
      Object.entries(inputs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  }
}
