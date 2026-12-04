import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { RepositoryRoot } from "@recognizer/core";
import { beforeAll, describe, expect, it } from "vitest";
import { analysisPortsOf, sayOf } from "../../../cli/test/analysis-ports.js";
import { REPO } from "../../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../../cli/test/language-behaviour-fixture.js";
import { ComplexityLimit } from "../../src/domain/measurement/complexity/complexity-limit.value-object.js";
import { ComplexityScope } from "../../src/domain/measurement/complexity/complexity-scope.value-object.js";
import { ModuleSource } from "../../src/domain/measurement/complexity/module-source.value-object.js";
import { GrammarCatalogue } from "../../src/domain/measurement/duplication/grammar-catalogue.value-object.js";
import { SourceFileName } from "../../src/domain/measurement/duplication/source-file-name.value-object.js";
import type { Parsers } from "../../src/domain/measurement/duplication/syntax.port.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../../src/domain/measurement/structure/structure-settings.value-object.js";
import {
  allParsers,
  GRAMMAR_RULES,
  measuredSources,
  ROOT,
  readJson,
} from "../duplication-helpers.js";

interface CrapCase {
  finding_id: string;
  measures: { complexity: number };
}

interface Planted {
  module: string;
  function: string;
  complexity: number;
}

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(join(directory, entry.name))
      : [join(directory, entry.name)],
  );
}

function sourcesUnder(base: string): Record<string, string> {
  const texts: Record<string, string> = {};

  for (const file of filesUnder(base)) {
    if (
      new GrammarCatalogue(GRAMMAR_RULES).ruleFor(new SourceFileName(file)) !==
      null
    ) {
      texts[relative(base, file).split("\\").join("/")] = readFileSync(
        file,
        "utf8",
      );
    }
  }

  return texts;
}

let parsers: Parsers;

beforeAll(async () => {
  parsers = await allParsers();
});

describe("the count against the C.R.A.P. corpus", () => {
  it("equals measures.complexity for all 60 cases across five languages", () => {
    const base = join(REPO, "fixtures/crap/corpus");
    const texts = sourcesUnder(base);
    const cases = readJson<{ cases: CrapCase[] }>(
      join(base, "expected.json"),
    ).cases;
    const counted = new Map<string, number>();

    for (const [module, text] of Object.entries(texts)) {
      const rule = new GrammarCatalogue(GRAMMAR_RULES).ruleFor(
        new SourceFileName(module),
      );

      if (rule === null) {
        continue;
      }

      for (const fn of new ModuleSource(module, text, rule).functions(
        parsers,
      )) {
        counted.set(fn.identity, fn.complexity);
      }
    }

    const matched = cases.filter((one) =>
      counted.has(one.finding_id.replace(/^crap:/, "")),
    );

    expect(cases).toHaveLength(60);
    expect(matched).toHaveLength(60);

    for (const one of cases) {
      expect(
        counted.get(one.finding_id.replace(/^crap:/, "")),
        one.finding_id,
      ).toBe(one.measures.complexity);
    }
  });
});

describe("the findings against the thresholds corpus", () => {
  it("reports exactly the 20 planted functions above 10, one each", () => {
    const base = join(REPO, "fixtures/coverage/corpus");
    const texts = sourcesUnder(base);
    const planted = readJson<{ planted: Planted[] }>(
      join(base, "expected.json"),
    ).planted;
    const { fake, scans } = measuredSources(texts);
    const findings = new ComplexityScope(
      scans,
      null,
      GRAMMAR_RULES,
      BEHAVIOUR,
    ).measure(
      analysisPortsOf(fake.io).source,
      RepositoryRoot.of(ROOT),
      sayOf(fake.io),
      parsers,
      new ComplexityLimit(DEFAULT_STRUCTURE_SETTINGS),
    ).warnings;
    const bare = (id: string) => id.replace(/::(?:[^:]*\.)?/, "::");
    const expected = planted
      .filter((one) => one.complexity > 10)
      .map((one) => `complexity:${one.module}::${one.function}`)
      .sort();

    expect(planted).toHaveLength(50);
    expect(expected).toHaveLength(20);
    expect(findings.map((one) => bare(one.id))).toEqual(expected);
  });
});
