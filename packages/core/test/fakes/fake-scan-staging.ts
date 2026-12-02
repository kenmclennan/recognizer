import {
  RepositoryRoot,
  type ScanStaging,
  type StagedScan,
} from "../../src/index.js";
import type { FakeScratch } from "./fake-scratch.js";

export class FakeScanStaging implements ScanStaging {
  readonly staged: {
    root: string;
    files: Map<string, string>;
  }[] = [];
  readonly discarded: string[] = [];

  constructor(private readonly scratch: FakeScratch) {}

  stage(input: {
    scans: StagedScan[];
    policyText: string | null;
  }): RepositoryRoot | null {
    const root = this.scratch.create();

    if (root === null) {
      return null;
    }

    const files = new Map<string, string>();

    for (const { language, text } of input.scans) {
      files.set(`.recognizer/cache/scan.${language}.json`, text);
    }

    if (input.policyText !== null) {
      files.set(".recognizer/policy.yaml", input.policyText);
    }

    this.staged.push({ root, files });

    return RepositoryRoot.of(root);
  }

  discard(root: RepositoryRoot): void {
    this.discarded.push(root.value);
    this.scratch.remove(root.value);
  }
}
