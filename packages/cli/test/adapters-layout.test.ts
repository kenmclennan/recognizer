import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const adapters = resolve(here, "../src/adapters");

const expected: Record<string, string[]> = {
  filesystem: [
    "active-run-adapter.ts",
    "agent-files-adapter.ts",
    "app-settings-adapter.ts",
    "app-state-file.ts",
    "baseline-adapter.ts",
    "cache-ignore.ts",
    "config-adapter.ts",
    "config-files.ts",
    "config-keys-adapter.ts",
    "diagnosis-translator.ts",
    "filesystem-failure.ts",
    "filesystem-policy-documents-adapter.ts",
    "filesystem-sensor-findings-files-adapter.ts",
    "filesystem-test-hashes-adapter.ts",
    "findings-adapter.ts",
    "findings-document-types.ts",
    "findings-files.ts",
    "findings-translator.ts",
    "plugin-registrations-adapter.ts",
    "policy-adapter.ts",
    "policy-translator.ts",
    "progress-translator.ts",
    "recent-folders-adapter.ts",
    "recent-views-adapter.ts",
    "recorded-scans-adapter.ts",
    "repository-files-adapter.ts",
    "repository-text.ts",
    "responsibilities-adapter.ts",
    "run-log-adapter.ts",
    "run-log-files.ts",
    "run-record-translator.ts",
    "save-repository-text.ts",
    "scan-answer-translator.ts",
    "scan-cache-adapter.ts",
    "scan-document-types.ts",
    "scan-documents-adapter.ts",
    "scan-lock-adapter.ts",
    "scan-marker-translator.ts",
    "scan-run-io.ts",
    "scan-run-paths.ts",
    "scan-staging-adapter.ts",
    "scan-ticks-adapter.ts",
    "scan-ticks-translator.ts",
    "scan-translator.ts",
    "setup-files-adapter.ts",
    "source-files-adapter.ts",
    "structure-adapter.ts",
    "view-adapter.ts",
    "view-translator.ts",
    "work-tree-adapter.ts",
    "yaml-keyed-text-adapter.ts",
  ],
  git: [
    "changes-adapter.ts",
    "forge-adapter.ts",
    "git-adapter.ts",
    "git-historical-scan-adapter.ts",
  ],
  memory: ["memory-scan-windows-adapter.ts", "memory-setup-surveys-adapter.ts"],
  plugins: [
    "check-sandbox-adapter.ts",
    "config-schema-adapter.ts",
    "describer-adapter.ts",
    "document-validators-adapter.ts",
    "installed-scanners.ts",
    "key-owners-adapter.ts",
    "plugin-templates-adapter.ts",
    "process-adapter.ts",
    "process-starts-adapter.ts",
    "programs-adapter.ts",
    "published-languages-adapter.ts",
    "repository-checks-adapter.ts",
    "scanners-adapter.ts",
    "scope-staging-adapter.ts",
    "selection-files-adapter.ts",
    "sensor-catalog-adapter.ts",
    "sensors-adapter.ts",
    "sink-io.ts",
    "survey-plugins-adapter.ts",
    "test-reports-adapter.ts",
  ],
  system: [
    "assistant-adapter.ts",
    "clock-adapter.ts",
    "digest-adapter.ts",
    "scratch-adapter.ts",
    "windows-adapter.ts",
  ],
  terminal: ["confirm-adapter.ts"],
};

describe("adapters layout", () => {
  it("adapters sit in the folder for their infrastructure", () => {
    const entries = readdirSync(adapters, { withFileTypes: true });

    expect(entries.length).toBeGreaterThan(0);
    expect(entries.filter((entry) => !entry.isDirectory())).toEqual([]);
    expect(entries.map((entry) => entry.name).sort()).toEqual(
      Object.keys(expected).sort(),
    );

    for (const [folder, files] of Object.entries(expected)) {
      expect(readdirSync(join(adapters, folder)).sort()).toEqual(files);
    }
  });

  it("only six modules import the yaml library", () => {
    const sources = resolve(here, "../src");
    const walk = (directory: string): string[] =>
      readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(directory, entry.name))
          : entry.name.endsWith(".ts")
            ? [join(directory, entry.name)]
            : [],
      );
    const importers = walk(sources)
      .filter((file) => /from "yaml"/.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(file.lastIndexOf("/") + 1))
      .sort();

    expect(importers).toEqual([
      "config-adapter.ts",
      "config-parse.ts",
      "filesystem-policy-documents-adapter.ts",
      "policy-translator.ts",
      "repository-checks-adapter.ts",
      "yaml-keyed-text-adapter.ts",
    ]);
  });
});
