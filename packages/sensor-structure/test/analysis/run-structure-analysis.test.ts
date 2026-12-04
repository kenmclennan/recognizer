import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Finding,
  MeasuredFiles,
  PluginName,
  type Repository,
  RepositoryRoot,
  type SensorFindings,
} from "@recognizer/core";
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
import {
  DEFAULT_STRUCTURE_SETTINGS,
  STRUCTURE_SENSOR_VERSION,
} from "../../src/domain/measurement/structure/structure-settings.value-object.js";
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

function storedWithDuplication(repository: Repository): SensorFindings {
  const { duplication } = DEFAULT_STRUCTURE_SETTINGS;

  return {
    sensor: { name: "structure", version: STRUCTURE_SENSOR_VERSION },
    commit: "c0ffee",
    modified: false,
    settings: { duplication },
    findings: [
      Finding.stored({
        id: "duplication:kept",
        kind: "duplication",
        severity: "warning",
        principle: "dont-repeat-yourself",
        summary: "kept",
        files: ["a/x.py"],
      }),
    ],
    inputs: new MeasuredFiles(repository, null).inputs(),
  };
}

function duplicationIds(document: SensorFindings | null): string[] {
  return (document?.findings ?? [])
    .filter((finding) => finding.kind === "duplication")
    .map((finding) => finding.id);
}

describe("runStructureAnalysis", () => {
  it("with parsers it measures, without them it carries", async () => {
    const fakes = createFakes();
    const repository = breaching("c0ffee");
    const ports = {
      findings: fakes.findings,
      source: fakes.source,
      digest: fakes.digest,
      languages: fakes.languages,
    };
    const structureFindings = new FakeStructureFindings(fakes.findings);
    const analysisPorts = { ...ports, findings: structureFindings };
    const input = {
      say: () => {},
      root: RepositoryRoot.of(ROOT),
      repository,
      policy: null,
      settings: DEFAULT_STRUCTURE_SETTINGS,
      rules: [PYTHON_RULE],
      sensor: PluginName.of("structure"),
    };

    fakes.source.files.set(`${ROOT}/a/x.py`, "import b.y\n");
    fakes.source.files.set(`${ROOT}/b/y.py`, "x = 1\n");
    fakes.findings.save(
      RepositoryRoot.of(ROOT),
      storedWithDuplication(repository),
    );

    const carried = new RunStructureAnalysisUseCase(
      analysisPorts,
      new StructureMeasuringService(
        ports,
        new DuplicationMeasuringService(ports),
      ),
    ).run({
      ...input,
      parsers: null,
    });

    expect(carried.error).toBeNull();
    expect(duplicationIds(carried.sensed.document)).toEqual([
      "duplication:kept",
    ]);
    expect(duplicationIds(structureFindings.readStructure())).toEqual([
      "duplication:kept",
    ]);
    expect(structureFindings.overlays).toHaveLength(0);

    const measured = new RunStructureAnalysisUseCase(
      analysisPorts,
      new StructureMeasuringService(
        ports,
        new DuplicationMeasuringService(ports),
      ),
    ).run({
      ...input,
      parsers: await pythonParsers(),
    });

    expect(measured.error).toBeNull();
    expect(duplicationIds(measured.sensed.document)).toEqual([]);
    expect(duplicationIds(structureFindings.readStructure())).toEqual([]);
    expect(structureFindings.overlays).toHaveLength(1);
  });
});
