import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PluginName, RepositoryRoot, UnitCache } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { Language, Parser } from "web-tree-sitter";
import { breaching, ROOT } from "../../../core/test/analysis/analysis-world.js";
import { createFakes } from "../../../core/test/fakes/container.js";
import { FIXTURE_LANGUAGES } from "../../../core/test/fakes/fixture-languages.js";
import { RunStructureAnalysisUseCase } from "../../src/application/measurement/run-structure-analysis/run-structure-analysis.use-case.js";
import { DuplicationMeasuringService } from "../../src/application/measurement/services/duplication-measuring.service.js";
import { StructureMeasuringService } from "../../src/application/measurement/services/structure-measuring.service.js";
import type { GrammarRule } from "../../src/domain/measurement/duplication/grammar-rule.port.js";
import type { Parsers } from "../../src/domain/measurement/duplication/syntax.port.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../../src/domain/measurement/structure/structure-settings.value-object.js";
import { FakeStructureFindings } from "../fakes/fake-structure-findings.js";

const GRAMMARS = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "sensor-structure",
  "grammars",
);

const PYTHON_VOCABULARY = (
  FIXTURE_LANGUAGES as unknown as { grammars: GrammarRule[] }[]
)
  .flatMap((language) => language.grammars)
  .find((grammar) => grammar.name === "python")?.vocabulary as NonNullable<
  GrammarRule["vocabulary"]
>;

const PYTHON_RULE: GrammarRule = {
  name: "python",
  extensions: [".py"],
  function_types: ["function_definition"],
  scope_types: ["class_definition"],
  branch_types: ["if_statement"],
  boolean_operators: ["and", "or"],
  bound_function_types: [],
  function_names: [],
  span: null,
  vocabulary: PYTHON_VOCABULARY,
};

async function pythonParsers(): Promise<Parsers> {
  await Parser.init();

  const parser = new Parser();

  parser.setLanguage(await Language.load(join(GRAMMARS, "python.wasm")));

  return new Map([["python", parser]]);
}

function world() {
  const fakes = createFakes();

  fakes.source.files.set(`${ROOT}/a/x.py`, "import b.y\n");
  fakes.source.files.set(`${ROOT}/b/y.py`, "x = 1\n");

  return fakes;
}

function inputOf(parsers: Parsers) {
  return {
    say: () => {},
    root: RepositoryRoot.of(ROOT),
    repository: breaching("c0ffee"),
    policy: null,
    settings: DEFAULT_STRUCTURE_SETTINGS,
    parsers,
    rules: [PYTHON_RULE],
    sensor: PluginName.of("structure"),
  };
}

describe("measureStructure", () => {
  it("measures the document runStructureAnalysis saves", async () => {
    const fakes = world();
    const parsers = await pythonParsers();
    const ports = {
      findings: fakes.findings,
      source: fakes.source,
      digest: fakes.digest,
      languages: fakes.languages,
    };

    const measured = new StructureMeasuringService(
      ports,
      new DuplicationMeasuringService(ports),
    ).measure(inputOf(parsers));
    const run = new RunStructureAnalysisUseCase(
      { ...ports, findings: new FakeStructureFindings(fakes.findings) },
      new StructureMeasuringService(
        ports,
        new DuplicationMeasuringService(ports),
      ),
    ).run(inputOf(parsers));

    expect(measured.error).toBeNull();
    expect(measured.sensed.document).toEqual(run.sensed.document);
    expect(measured.commit).toBe("c0ffee");
    expect(measured.modified).toBe(false);
  });

  it("touches only the two unit cache methods of the findings port", async () => {
    const fakes = world();
    const parsers = await pythonParsers();
    const calls: string[] = [];
    const findings = new Proxy(
      {
        readUnitCache: () => {
          calls.push("readUnitCache");

          return { cache: UnitCache.empty(), problem: null };
        },
        writeUnitCache: () => {
          calls.push("writeUnitCache");

          return { problem: null };
        },
      },
      {
        get(target, member) {
          if (member in target) {
            return target[member as keyof typeof target];
          }

          throw new Error(`unexpected findings call: ${String(member)}`);
        },
      },
    );

    const ports = {
      findings,
      source: fakes.source,
      digest: fakes.digest,
      languages: fakes.languages,
    };
    const measured = new StructureMeasuringService(
      ports,
      new DuplicationMeasuringService(ports),
    ).measure(inputOf(parsers));

    expect(measured.error).toBeNull();
    expect(calls.every((call) => call.endsWith("UnitCache"))).toBe(true);
  });
});
