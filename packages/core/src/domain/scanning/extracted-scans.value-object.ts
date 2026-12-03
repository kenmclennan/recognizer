import { Repository } from "../repository.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ExtractOutcome } from "./extraction-request.value-object.js";
import type { ScannerQueries } from "./scanners.port.js";

export class ExtractedScans {
  private constructor(
    private readonly parts: readonly Repository[],
    private readonly missing: readonly string[],
  ) {}

  static read(
    root: RepositoryRoot,
    detected: readonly string[],
    failed: ReadonlySet<string>,
    scanners: Pick<ScannerQueries, "readCached">,
  ): ExtractedScans {
    const parts: Repository[] = [];
    const missing: string[] = [];

    for (const language of detected) {
      const cached = failed.has(language)
        ? null
        : scanners.readCached(root, language);

      if (cached === null) {
        missing.push(language);
      } else {
        parts.push(cached);
      }
    }

    return new ExtractedScans(parts, missing);
  }

  outcome(): ExtractOutcome {
    return {
      stopped: false,
      repository: Repository.join([...this.parts]),
      missing: [...this.missing],
    };
  }
}
