import { join } from "node:path";
import type { ScanStaging, Scratch, StagedScan } from "@recognizer/core";
import { RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { CACHE } from "./scan-cache-adapter.js";

export class ScanStagingAdapter implements ScanStaging {
  constructor(
    private readonly io: Io,
    private readonly scratch: Scratch,
  ) {}

  stage(input: {
    scans: StagedScan[];
    policyText: string | null;
  }): RepositoryRoot | null {
    const folder = this.scratch.create();

    if (folder === null) {
      return null;
    }

    for (const { language, text } of input.scans) {
      this.io.writeFile(join(folder, CACHE, `scan.${language}.json`), text);
    }

    if (input.policyText !== null) {
      this.io.writeFile(
        join(folder, RepositoryRoot.FOLDER, "policy.yaml"),
        input.policyText,
      );
    }

    return RepositoryRoot.of(folder);
  }

  discard(root: RepositoryRoot): void {
    this.scratch.remove(root.value);
  }
}
