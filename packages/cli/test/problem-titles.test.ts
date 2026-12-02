import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ProblemTitle, RETIRED_POLICY_KEYS } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { RETIRED_KEYS as RETIRED_CONFIG } from "../src/config-retired.js";
import { REPO } from "./helpers.js";

const CODES = [
  "config-yaml",
  "config-retired",
  "config-empty",
  "config-duplicate-suite",
  "config-invalid",
  "policy-invalid",
  "scan-missing",
  "scan-stale",
  "policy-entry",
  "policy-forbid",
  "policy-retired",
  "scanner-missing",
  "scanner-ambiguous",
  "scanner-choice",
  "sensor-gap",
  "plugin-missing",
  "plugin-manifest",
  "plugin-protocol",
  "plugin-scan-schema",
  "plugin-tests-report",
  "plugin-grammar-vocabulary",
  "plugin-grammar-fields",
  "plugin-settings",
  "describer-gap",
  "unregistered-plugin",
  "unregistered-program",
];

const RETIRED_NAMES = [
  ...RETIRED_CONFIG.flatMap((key) => key.path),
  ...RETIRED_POLICY_KEYS,
].filter(
  (name) => !["sensors", "describer", "install", "manifest"].includes(name),
);

describe("problem titles", () => {
  it("every code has a plain title", () => {
    expect(CODES.length).toBeGreaterThan(0);
    expect(ProblemTitle.codes().sort()).toEqual([...CODES].sort());

    for (const code of ProblemTitle.codes()) {
      const title = new ProblemTitle(code).text("x");

      expect(title.length, code).toBeGreaterThan(0);
      expect(title, code).not.toMatch(/[/._]/);
      expect(title.toLowerCase(), code).not.toContain("thresholds");
      expect(title.toLowerCase(), code).not.toContain("module");

      for (const name of RETIRED_NAMES) {
        expect(title.toLowerCase(), `${code} names ${name}`).not.toContain(
          name.toLowerCase(),
        );
      }
    }
  });

  it("problem titles name a language by the display the scanners publish", () => {
    const published = JSON.parse(
      readFileSync(join(REPO, "fixtures/plugins/languages.json"), "utf8"),
    ) as { name: string; display: string }[];
    const display = (id: string) =>
      published.find((language) => language.name === id)?.display ?? id;

    expect(published.map((language) => display(language.name))).toEqual([
      "Python",
      "TypeScript",
      "Kotlin",
      "Rust",
      "C#",
    ]);
    expect(new ProblemTitle("scanner-missing").text("csharp", display)).toBe(
      "No scanner for C#",
    );
    expect(new ProblemTitle("scanner-missing").text("zig", display)).toBe(
      "No scanner for zig",
    );
    expect(new ProblemTitle("scanner-missing").text("scanners", display)).toBe(
      "No scanner is installed",
    );
  });
});
