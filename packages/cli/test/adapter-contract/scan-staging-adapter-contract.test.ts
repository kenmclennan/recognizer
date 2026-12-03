import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { RepositoryRoot, ScanStaging } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeScanStaging } from "../../../core/test/fakes/fake-scan-staging.js";
import { ScanStagingAdapter } from "../../src/adapters/filesystem/scan-staging-adapter.js";
import { ScratchAdapter } from "../../src/adapters/system/scratch-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { FakeScratch } from "../support/index.js";

interface Subject {
  staging: ScanStaging;
  files(folder: string): Map<string, string>;
  present(folder: string): boolean;
}

function walk(root: string, folder: string, into: Map<string, string>): void {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);

    if (statSync(path).isDirectory()) {
      walk(root, path, into);
    } else {
      into.set(relative(root, path), readFileSync(path, "utf8"));
    }
  }
}

function suite(title: string, make: (nothing?: boolean) => Subject): void {
  describe(title, () => {
    it("stage writes each scan unchanged and the policy only when given", () => {
      const { staging, files } = make();
      const folder = staging.stage({
        scans: [
          { language: "python", text: '{"a":1}' },
          { language: "kotlin", text: "  {}\n" },
        ],
        policyText: null,
      })?.value as string;

      expect([...files(folder).entries()].sort()).toEqual([
        [join(".recognizer", "cache", "scan.kotlin.json"), "  {}\n"],
        [join(".recognizer", "cache", "scan.python.json"), '{"a":1}'],
      ]);

      const withPolicy = staging.stage({
        scans: [{ language: "python", text: "{}" }],
        policyText: "rules: []\n",
      })?.value as string;

      expect(files(withPolicy).get(join(".recognizer", "policy.yaml"))).toBe(
        "rules: []\n",
      );
    });

    it("discard removes the folder", () => {
      const { staging, present } = make();
      const staged = staging.stage({ scans: [], policyText: null });
      const folder = staged?.value as string;

      expect(present(folder)).toBe(true);

      staging.discard(staged as RepositoryRoot);

      expect(present(folder)).toBe(false);
    });

    it("stage returns null when no scratch folder can be made", () => {
      const { staging } = make(true);

      expect(staging.stage({ scans: [], policyText: null })).toBeNull();
    });
  });
}

suite("ScanStaging contract (fake)", (nothing = false) => {
  const scratch = new FakeScratch();
  const staging = new FakeScanStaging(scratch);

  if (nothing) {
    scratch.create = () => null;
  }

  return {
    staging,
    files: (folder) =>
      new Map(
        [
          ...(staging.staged.find((one) => one.root === folder)?.files ?? []),
        ].map(([path, text]) => [join(...path.split("/")), text]),
      ),
    present: (folder) => scratch.folders.has(folder),
  };
});

suite("ScanStaging contract (real adapter)", (nothing = false) => {
  const scratch = new ScratchAdapter(makeTempDir("scan-staging-contract-"));

  if (nothing) {
    scratch.create = () => null;
  }

  return {
    staging: new ScanStagingAdapter(nodeIo(), scratch),
    files: (folder) => {
      const found = new Map<string, string>();

      walk(folder, folder, found);

      return found;
    },
    present: (folder) => existsSync(folder),
  };
});
