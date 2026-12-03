import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_DUPLICATION_SETTINGS, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { DigestAdapter } from "../../cli/src/adapters/system/digest-adapter.js";
import { analysisPortsOf, sayOf } from "../../cli/test/analysis-ports.js";
import { REPO } from "../../cli/test/helpers.js";
import { ParsingAdapter } from "../src/adapters/parsing-adapter.js";
import { DuplicationMeasuringService } from "../src/application/measurement/services/duplication-measuring.service.js";
import { FunctionSearch } from "../src/domain/measurement/duplication/found-function.value-object.js";
import { FunctionIdentities } from "../src/domain/measurement/duplication/function-identities.value-object.js";
import { FunctionUnits } from "../src/domain/measurement/duplication/function-units.value-object.js";
import { GrammarCatalogue } from "../src/domain/measurement/duplication/grammar-catalogue.value-object.js";
import type { GrammarRule } from "../src/domain/measurement/duplication/grammar-rule.port.js";
import { NormalisedShape } from "../src/domain/measurement/duplication/normalised-shape.value-object.js";
import { SourceFileName } from "../src/domain/measurement/duplication/source-file-name.value-object.js";
import { TrivialShape } from "../src/domain/measurement/duplication/trivial-shape.specification.js";
import { Vocabulary } from "../src/domain/measurement/duplication/vocabulary.value-object.js";
import {
  allParsers,
  GRAMMAR_RULES,
  measuredFixture,
  measuredSources,
  ROOT,
  ruleNamed,
} from "./duplication-helpers.js";

const SHAPES: [string, "constructor" | "accessor" | null][] = [
  ["class A { A(int a, int b) { this.a = a; this.b = 2; } }", "constructor"],
  ["class A { A(int a) { this.a = a + 1; } }", null],
  ["class A { A(int a) { this.a = other; } }", null],
  ["class A { A(int a) { this.a = a; Run(); } }", null],
  ["class A { A(int a) { this.a += a; } }", null],
  [
    'class A { int F() { return this.s.Section("k").Entry("x", 0); } }',
    "accessor",
  ],
  ['class A { int F => this.s.Section("k").Entry("x", 0); }', "accessor"],
  ["class A { int F => this.items[0]; }", "accessor"],
  ["class A { int F(int k) { return this.s.Get(k); } }", null],
  ["class A { int F() { var x = this.s; return x; } }", null],
  ["class A { int F { get { return this.s.Get(1); } } }", "accessor"],
];

async function csharp(source: string) {
  const parsers = await new ParsingAdapter().loadParsers(["csharp"]);
  const tree = parsers.get("csharp")?.parse(source);
  const found = new FunctionSearch(ruleNamed("csharp")).in(
    tree?.rootNode as never,
  );

  return found;
}

const LANGUAGE_SHAPES: [string, string, "constructor" | "accessor" | null][] = [
  [
    "python",
    "class A:\n    def __init__(self, a, b):\n        self.a = a\n        self.b = 2\n",
    "constructor",
  ],
  [
    "python",
    "class A:\n    def __init__(self, a):\n        self.a = a + 1\n",
    null,
  ],
  [
    "python",
    "class A:\n    def f(self):\n        return self.s.get(1)\n",
    "accessor",
  ],
  [
    "python",
    "class A:\n    def f(self, k):\n        return self.s.get(k)\n",
    null,
  ],
  [
    "typescript",
    "class A { constructor(a, b) { this.a = a; this.b = 2; } }",
    "constructor",
  ],
  ["typescript", "class A { constructor(a) { this.a = a + 1; } }", null],
  ["typescript", "class A { f() { return this.s.get(1); } }", "accessor"],
  ["typescript", "class A { f(k) { return this.s.get(k); } }", null],
  [
    "rust",
    "impl A { fn new(a: i32, b: i32) -> A { A { a, b: 2 } } }",
    "constructor",
  ],
  ["rust", "impl A { fn new(a: i32) -> A { A { a: a + 1 } } }", null],
  ["rust", "impl A { fn f(&self) -> i32 { self.s.get(1) } }", "accessor"],
  ["rust", "impl A { fn f(&self, k: i32) -> i32 { self.s.get(k) } }", null],
  [
    "kotlin",
    "class A { fun init(a: Int, b: Int) { this.a = a; this.b = 2 } }",
    "constructor",
  ],
  ["kotlin", "class A { fun init(a: Int) { this.a = a + 1 } }", null],
  ["kotlin", "class A { fun f(): Int { return this.s.get(1) } }", "accessor"],
  ["kotlin", "class A { fun f(k: Int): Int { return this.s.get(k) } }", null],
];

describe("the shapes of the Python, TypeScript, Rust and Kotlin grammars", () => {
  for (const [language, source, shape] of LANGUAGE_SHAPES) {
    it(`classifies ${language} ${JSON.stringify(source)} as ${shape ?? "neither shape"}`, async () => {
      const parsers = await new ParsingAdapter().loadParsers([language]);
      const tree = parsers.get(language)?.parse(source);
      const found = new FunctionSearch(ruleNamed(language)).in(
        tree?.rootNode as never,
      );
      const target = found.at(-1);

      expect(target).toBeDefined();
      expect(
        new TrivialShape(Vocabulary.of(ruleNamed(language))).isSatisfiedBy(
          target!.node,
        ),
      ).toBe(shape !== null);
    });
  }
});

describe("the C# shapes and normalisation held over from the Python sensor", () => {
  for (const [source, shape] of SHAPES) {
    it(`classifies ${source} as ${shape ?? "neither shape"}`, async () => {
      const [first] = await csharp(source);

      expect(first).toBeDefined();
      expect(
        new TrivialShape(Vocabulary.of(ruleNamed("csharp"))).isSatisfiedBy(
          first!.node,
        ),
      ).toBe(shape !== null);
    });
  }

  it("keeps a call's method name and loses the receiver name", async () => {
    const of = async (source: string) => {
      const [first] = await csharp(source);

      return JSON.stringify(
        NormalisedShape.of(first!.node, Vocabulary.of(ruleNamed("csharp")))
          ?.tree ?? null,
      );
    };
    const first = await of("class A { int F() { return one.Go(x); } }");
    const second = await of("class A { int F() { return two.Go(y); } }");
    const third = await of("class A { int F() { return one.Stop(x); } }");

    expect(first).toBe(second);
    expect(first).not.toBe(third);
  });

  it("finds nothing in the real C# fixture", async () => {
    const { fake, scans } = measuredFixture("fixtures/csharp/sample");

    expect(
      new DuplicationMeasuringService(analysisPortsOf(fake.io)).measure(
        {
          say: sayOf(fake.io),
          parsers: await allParsers(),
          rules: GRAMMAR_RULES,
        },
        RepositoryRoot.of(ROOT),
        scans,
        DEFAULT_DUPLICATION_SETTINGS,
      ),
    ).toEqual([]);
  });

  it("skips a file that is not valid UTF-8 and says so", async () => {
    const { fake, scans } = measuredSources({ "a.py": "x" });
    const bytes = Buffer.from([0xff, 0xfe, 0xfd]);
    const io = { ...fake.io, readBytes: () => bytes };

    expect(
      new DuplicationMeasuringService(analysisPortsOf(io)).measure(
        { say: sayOf(io), parsers: await allParsers(), rules: GRAMMAR_RULES },
        RepositoryRoot.of(ROOT),
        scans,
        DEFAULT_DUPLICATION_SETTINGS,
      ),
    ).toEqual([]);
    expect(fake.err()).toContain("duplication: skipped a.py: not valid UTF-8");
  });

  it("measures this repository's own TypeScript without throwing and with unique ids", async () => {
    const parsers = await allParsers();
    const source = readFileSync(
      join(
        REPO,
        "packages/sensor-structure/src/domain/measurement/duplication/trivial-shape.specification.ts",
      ),
      "utf8",
    );
    const rule = new GrammarCatalogue(GRAMMAR_RULES).ruleFor(
      new SourceFileName("shapes.ts"),
    ) as GrammarRule;
    const tree = parsers.get(rule.name)?.parse(source);

    if (tree === undefined || tree === null) {
      throw new Error("the typescript parser is not loaded");
    }

    const units = new FunctionUnits(
      rule,
      { ...DEFAULT_DUPLICATION_SETTINGS, min_lines: 1, min_nodes: 1 },
      new DigestAdapter().sha1Prefix,
    ).in(
      "packages/sensor-structure/src/domain/measurement/duplication/trivial-shape.specification.ts",
      tree.rootNode,
    );

    tree.delete();

    const identities = new FunctionIdentities(
      units.map(
        (unit) => [unit.module, unit.qualified, unit.startLine] as const,
      ),
    ).all();

    expect(units.length).toBeGreaterThan(0);
    expect(new Set(identities).size).toBe(identities.length);
  });
});
