import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CheckedFindings,
  type Finding,
  LanguageBehaviour,
  type LanguageRule,
  PluginName,
  type PolicyRule,
  type ReportedNew,
  type Repository,
  type SentenceRecord,
  ViolationRanking,
} from "@recognizer/core";
import { parseBaseline, parsePolicy, readRepository } from "recognizer";
import { sensorFindingsDocument } from "recognizer/sensor-library";
import { describe, expect, it } from "vitest";
import { StructureSensing } from "../src/domain/measurement/structure/structure-sensing.value-object.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../src/domain/measurement/structure/structure-settings.value-object.js";
import { declaredSentenceOf } from "../src/sentences.js";
import { REPO } from "./helpers.js";

class GoldenFixture {
  private static readonly SENSOR = PluginName.of("structure");

  private static readonly BEHAVIOUR = new LanguageBehaviour(
    JSON.parse(
      readFileSync(join(REPO, "fixtures/plugins/languages.json"), "utf8"),
    ) as LanguageRule[],
  );

  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly baselineText: string | null,
  ) {}

  static named(
    name: string,
    options: { policy?: string | null; extraScans?: object[] } = {},
  ): GoldenFixture {
    const scan = GoldenFixture.json(`fixtures/${name}/scan.json`);
    const policy =
      options.policy === undefined
        ? GoldenFixture.text(`fixtures/${name}/.recognizer/policy.yaml`)
        : options.policy;

    return new GoldenFixture(
      readRepository([
        { language: "python", document: scan },
        ...(options.extraScans ?? []).map((document) => ({
          language: "typescript",
          document,
        })),
      ]),
      policy === null ? null : parsePolicy(policy),
      policy === null
        ? null
        : GoldenFixture.text(
            `fixtures/${name}/.recognizer/baselines/violations.json`,
          ),
    );
  }

  static example(path: string): GoldenFixture {
    const scan = GoldenFixture.json(path) as {
      modules: { language: string }[];
    };

    return new GoldenFixture(
      readRepository([
        { language: scan.modules[0]?.language ?? "python", document: scan },
      ]),
      null,
      null,
    );
  }

  static json(path: string): unknown {
    return JSON.parse(GoldenFixture.text(path));
  }

  private static text(path: string): string {
    return readFileSync(join(REPO, path), "utf8");
  }

  findings(): readonly Finding[] {
    return this.sensed().document.findings;
  }

  moduleCount(): number {
    return this.repository.files.length;
  }

  report(): Record<string, unknown> {
    const sensed = this.sensed();
    const written = sensorFindingsDocument(sensed.document).findings;
    const checked = new CheckedFindings(GoldenFixture.SENSOR, [
      {
        ...sensed.document,
        findings: sensed.document.findings.map((finding, index) =>
          finding.with({
            summary: declaredSentenceOf(written[index] as SentenceRecord),
          }),
        ),
      },
    ]);
    const analysis = {
      warnings: checked.warnings().map((reported) => this.printed(reported)),
      metrics: sensed.metrics.map(({ fan_in, fan_out, ...row }) => ({
        ...row,
        duplication: null,
      })),
      folder_metrics: sensed.folder_metrics.map(({ id, ...row }) => ({
        id,
        ...Object.fromEntries(
          Object.entries(row).map(([key, value]) => [`folder_${key}`, value]),
        ),
      })),
    };

    if (this.baselineText === null) {
      return analysis;
    }

    const ranked = ViolationRanking.against(
      checked
        .candidates()
        .flatMap((candidate) =>
          candidate.value.type === "violation"
            ? [candidate.value.value.violation]
            : [],
        ),
      parseBaseline(this.baselineText),
    );

    return {
      violations: ranked.violations.map((violation) =>
        this.violation(violation),
      ),
      new: ranked.new.map((violation) => this.violation(violation)),
      fixed: ranked.fixed,
      ...analysis,
    };
  }

  private sensed() {
    return new StructureSensing(
      this.repository,
      this.policy,
      DEFAULT_STRUCTURE_SETTINGS,
      GoldenFixture.BEHAVIOUR,
    ).sense({
      sensor: GoldenFixture.SENSOR,
      commit: "c0ffee",
      modified: false,
    });
  }

  private violation(violation: ReportedNew) {
    return {
      ...(violation.grown ? { grown: true } : {}),
      from: violation.file,
      rule: violation.rule,
      imports: violation.dependencies.map((one) => ({
        to: one.to,
        kind: one.kind,
        lines: [...one.lines],
      })),
    };
  }

  private printed(reported: ReturnType<CheckedFindings["warnings"]>[number]) {
    const finding =
      reported.type === "warning" ? reported.value.toFinding() : reported.value;
    const modules = [...finding.files];

    return {
      id: finding.kind,
      principle: finding.principle,
      fix_pattern: finding.fixPattern,
      summary: finding.summary,
      evidence:
        finding.kind === "cycle"
          ? {
              modules,
              edges: (finding.dependencies ?? []).map(({ from, to }) => ({
                from,
                to,
              })),
            }
          : { modules },
    };
  }
}

class Expected {
  constructor(private readonly document: Record<string, unknown>) {}

  static of(path: string): Expected {
    return new Expected(GoldenFixture.json(path) as Record<string, unknown>);
  }

  engineOwned(): Record<string, unknown> {
    const {
      baseline: _baseline,
      measured: _measured,
      not_measured: _notMeasured,
      unmeasured_parts: _unmeasured,
      ...owned
    } = this.document;

    return owned;
  }

  field(name: string): unknown {
    return this.document[name];
  }
}

describe("the structure engine over fixtures/check", () => {
  it("reports what fixtures/check/expected.json lists", () => {
    expect(GoldenFixture.named("check").report()).toEqual(
      Expected.of("fixtures/check/expected.json").engineOwned(),
    );
  });

  it("reports nothing when the policy ignores every file", () => {
    const policy = readFileSync(
      join(REPO, "fixtures/check/.recognizer/policy.yaml"),
      "utf8",
    ).replace("ignore: [tests/**]", 'ignore: ["**"]');

    expect(GoldenFixture.named("check", { policy }).findings()).toEqual([]);
  });

  it("does not report a baseline entry as fixed because another scan lacks it", () => {
    const other = {
      ...(GoldenFixture.json("fixtures/check/scan.json") as object),
      modules: [
        {
          id: "web/index.ts",
          language: "typescript",
          kind: "module",
          members: [],
        },
      ],
      edges: [],
      foreign: [],
    };

    expect(
      GoldenFixture.named("check", { extraScans: [other] }).report().fixed,
    ).toEqual(Expected.of("fixtures/check/expected.json").field("fixed"));
  });
});

describe("the structure engine over fixtures/check-warnings", () => {
  it("reports what expected-policy.json lists with a policy", () => {
    const report = GoldenFixture.named("check-warnings").report();

    expect(report).toEqual(
      Expected.of("fixtures/check-warnings/expected-policy.json").engineOwned(),
    );
    expect(report.violations).toHaveLength(1);
    expect(report.warnings).toHaveLength(5);
  });

  it("reports what expected-no-policy.json lists without a policy", () => {
    expect(
      GoldenFixture.named("check-warnings", { policy: null }).report(),
    ).toEqual(
      Expected.of(
        "fixtures/check-warnings/expected-no-policy.json",
      ).engineOwned(),
    );
  });
});

describe("the structure engine over the scan schema examples", () => {
  it.each(["design-example.json", "all-kinds.json"])(
    "analyses schema/examples/valid/%s without a policy",
    (name) => {
      const fixture = GoldenFixture.example(`schema/examples/valid/${name}`);
      const report = fixture.report();

      expect((report.metrics as unknown[]).length).toBeGreaterThanOrEqual(
        fixture.moduleCount(),
      );
      expect(Array.isArray(report.warnings)).toBe(true);
    },
  );
});
