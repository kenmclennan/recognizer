import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { InstalledPlugin, type Manifest } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { ScannerGrammars } from "../src/domain/scanner-grammars.value-object.js";
import { BIN, REPO } from "./helpers.js";

const example = (): Manifest =>
  JSON.parse(
    readFileSync(
      join(REPO, "schema/manifest-examples/valid/scanner.json"),
      "utf8",
    ),
  ) as Manifest;

const withGrammars = (grammars: Record<string, unknown>[]): Manifest => ({
  ...example(),
  name: "acme",
  languages: [
    {
      ...((example().languages ?? [])[0] as Record<string, unknown>),
      grammars,
    },
  ],
});

const gapsOf = (manifest: Manifest) =>
  new ScannerGrammars(
    new InstalledPlugin({
      kind: "scanner",
      name: "acme",
      command: "recognizer-scan-acme",
      manifest,
      judgement: "current",
      schema: "undeclared",
    }),
  ).gaps();

describe("ScannerGrammars", () => {
  it("names the scanner and a grammar with no vocabulary", () => {
    expect(gapsOf(withGrammars([{ name: "acme-grammar" }]))).toEqual([
      {
        code: "grammar-vocabulary",
        suite: null,
        line: "recognizer-scan-acme publishes no vocabulary for the acme-grammar grammar, so structural analysis reads comments and literals into fingerprints and treats no function shape as trivial",
      },
    ]);
  });

  it("names the scanner and a grammar whose vocabulary has no fields key", () => {
    expect(
      gapsOf(
        withGrammars([
          { name: "python", vocabulary: { comment_markers: ["x"] } },
        ]),
      ),
    ).toEqual([
      {
        code: "grammar-fields",
        suite: null,
        line: "recognizer-scan-acme publishes no fields declaration for the python grammar, so it is unknown whether structural analysis can name a function or count operator-based complexity",
      },
    ]);
  });

  it("reports both gaps when one grammar lacks a vocabulary and another its fields", () => {
    expect(
      gapsOf(
        withGrammars([
          { name: "alpha" },
          { name: "beta", vocabulary: {} },
          { name: "gamma", vocabulary: { fields: {} } },
        ]),
      ).map((gap) => gap.code),
    ).toEqual(["grammar-vocabulary", "grammar-fields"]);
  });

  it("passes a grammar that publishes a fields role", () => {
    expect(
      gapsOf(
        withGrammars([
          { name: "python", vocabulary: { fields: { name: "name" } } },
        ]),
      ),
    ).toEqual([]);
  });

  it("passes a grammar whose empty fields object declares no field carries a role", () => {
    expect(
      gapsOf(withGrammars([{ name: "kotlin", vocabulary: { fields: {} } }])),
    ).toEqual([]);
  });

  it("passes a manifest that publishes no grammars", () => {
    expect(
      gapsOf({ ...example(), languages: [{ name: "acme" }] } as Manifest),
    ).toEqual([]);
  });
});

const checkAgainstAcme = (languages?: string, scanners?: string) => {
  const directory = makeTempDir("structure-check-");
  const registry = join(directory, "registry");
  const scanner = join(directory, "recognizer-scan-acme");
  const manifest = JSON.stringify(
    withGrammars([
      {
        name: "acme-grammar",
        extensions: [".acme"],
        function_types: [],
        scope_types: [],
        branch_types: [],
        boolean_operators: [],
        bound_function_types: [],
      },
    ]),
  );
  const {
    RECOGNIZER_LANGUAGES: _inherited,
    RECOGNIZER_SCANNERS: _inheritedScanners,
    ...inherited
  } = process.env;

  mkdirSync(registry);
  writeFileSync(
    scanner,
    `#!/bin/sh\ncat <<'RECOGNIZER_EOF'\n${manifest}\nRECOGNIZER_EOF\n`,
  );
  chmodSync(scanner, 0o755);
  writeFileSync(
    join(registry, "scanner-acme.json"),
    `${JSON.stringify({
      registration_version: 1,
      kind: "scanner",
      name: "acme",
      command: [scanner],
      manifest: [scanner, "manifest"],
      source: "user",
    })}\n`,
  );

  const checked = spawnSync(
    process.execPath,
    [BIN, "check", "--repository", directory],
    {
      encoding: "utf8",
      env: {
        ...inherited,
        RECOGNIZER_PLUGIN_DIRS: `:${registry}`,
        ...(languages === undefined ? {} : { RECOGNIZER_LANGUAGES: languages }),
        ...(scanners === undefined ? {} : { RECOGNIZER_SCANNERS: scanners }),
      },
    },
  );

  return {
    status: checked.status,
    gaps: (
      JSON.parse(checked.stdout) as {
        gaps: { code: string; line: string }[];
      }
    ).gaps,
  };
};

describe("the check verb", () => {
  it("reports an installed scanner's grammar with no vocabulary as a gap", () => {
    const answer = checkAgainstAcme();

    expect(answer.status).toBe(0);
    expect(answer.gaps.map((gap) => gap.code)).toContain("grammar-vocabulary");
    expect(
      answer.gaps.find((gap) => gap.code === "grammar-vocabulary")?.line,
    ).toContain(
      "recognizer-scan-acme publishes no vocabulary for the acme-grammar grammar",
    );
  });

  it("judges every installed scanner when RECOGNIZER_LANGUAGES is empty", () => {
    expect(checkAgainstAcme("").gaps.map((gap) => gap.code)).toContain(
      "grammar-vocabulary",
    );
  });

  it("judges a scanner that claims a language in RECOGNIZER_LANGUAGES", () => {
    expect(
      checkAgainstAcme("rust,python").gaps.map((gap) => gap.code),
    ).toContain("grammar-vocabulary");
  });

  it("ignores a scanner that claims none of the languages in RECOGNIZER_LANGUAGES", () => {
    const answer = checkAgainstAcme("rust");

    expect(answer.status).toBe(0);
    expect(answer.gaps).toEqual([]);
  });

  it("judges the scanner RECOGNIZER_SCANNERS names for a language it claims", () => {
    expect(
      checkAgainstAcme("python", "python=acme").gaps.map((gap) => gap.code),
    ).toContain("grammar-vocabulary");
  });

  it("ignores a claiming scanner when RECOGNIZER_SCANNERS names another for that language", () => {
    const answer = checkAgainstAcme("python", "python=other");

    expect(answer.status).toBe(0);
    expect(answer.gaps).toEqual([]);
  });
});
