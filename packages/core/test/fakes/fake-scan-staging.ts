import type { ScanStaging, StagedScan } from "../../src/index.js";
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
  }): string | null {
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

    return root;
  }

  discard(root: string): void {
    this.discarded.push(root);
    this.scratch.remove(root);
  }
}
