import { type DocumentFreshness, measuredWithin } from "../freshness.js";
import type { PolicyRule } from "../policy-rule.js";
import type { Repository } from "../repository.js";

export class MeasuredFiles {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
  ) {}

  of(freshness: DocumentFreshness, narrowedByPolicy: boolean): string[] {
    return measuredWithin(
      freshness,
      narrowedByPolicy
        ? new Set(this.repository.graphKeeping(this.policy).ids)
        : null,
    );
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
