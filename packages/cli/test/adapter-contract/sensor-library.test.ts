import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Repository } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { parsePolicy } from "../../src/adapters/filesystem/policy-translator.js";
import { readRepository } from "../../src/adapters/filesystem/scan-translator.js";
import {
  DuplicatedLines,
  loadStructureInputs,
} from "../../src/sensor-library.js";
import { FIXTURE } from "../helpers.js";
import { StructureFindingFactory } from "../support/structure-finding-factory.js";

describe("loadStructureInputs", () => {
  it("reads the scan caches and the policy of a repository", () => {
    const root = makeTempDir("sensor-library-");

    mkdirSync(join(root, ".recognizer/cache"), { recursive: true });
    cpSync(
      join(FIXTURE, "scan.json"),
      join(root, ".recognizer/cache/scan.python.json"),
    );
    cpSync(
      join(FIXTURE, ".recognizer/policy.yaml"),
      join(root, ".recognizer/policy.yaml"),
    );

    const loaded = loadStructureInputs(root);

    expect(loaded.repository).toEqual(
      readRepository([
        {
          language: "python",
          document: JSON.parse(
            readFileSync(join(FIXTURE, "scan.json"), "utf8"),
          ),
        },
      ]),
    );
    expect(loaded.policy).toEqual(
      parsePolicy(
        readFileSync(join(FIXTURE, ".recognizer/policy.yaml"), "utf8"),
      ),
    );
  });

  it("returns an empty repository and no policy when nothing is cached", () => {
    const loaded = loadStructureInputs(makeTempDir("sensor-library-empty-"));

    expect(loaded.repository).toEqual(Repository.empty);
    expect(loaded.policy).toBeNull();
  });
});

describe("DuplicatedLines", () => {
  it("exports DuplicatedLines", () => {
    const findings = new StructureFindingFactory();
    const finding = (id: string, lines: [number, number][]) =>
      findings
        .warning("duplication", {
          id: `duplication:${id}`,
          files: ["a.ts"],
          members: lines.map((span, index) => ({
            file: "a.ts",
            name: `f${index}`,
            lines: span,
          })),
        })
        .toFinding();

    expect(
      new DuplicatedLines([
        finding("one", [
          [1, 5],
          [10, 12],
        ]),
        finding("two", [[4, 8]]),
      ]).byModule(),
    ).toEqual({ "a.ts": 11 });
  });
});
