import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type LeftDocument,
  type Manifest,
  PluginEvents,
  PluginManifest,
} from "../../src/index.js";
import { FakeDocumentValidators } from "../fakes/fake-document-validators.js";

const REPO = resolve(__dirname, "../../../..");

const example = (file: string): Manifest =>
  JSON.parse(
    readFileSync(resolve(REPO, "schema/manifest-examples/valid", file), "utf8"),
  ) as Manifest;

const SENSE = ["recognizer", "sense", "crap"].join("-");

const sensor = () => example("sensor-crap.json");
const scanner = () => example("scanner.json");

const withSettings = (settings: unknown[], extra: object = {}): Manifest =>
  ({
    ...sensor(),
    metrics: [{ name: "complexity" }],
    suite_keys: undefined,
    settings,
    ...extra,
  }) as Manifest;

describe("PluginManifest", () => {
  it("passes the manifest protocol to the sentence check", () => {
    const base = sensor();
    const [first] = base.findings as NonNullable<Manifest["findings"]>;
    const counted = {
      ...(first as NonNullable<typeof first>),
      sentence: {
        requires: [],
        parts: [[{ text: "{evidence.members|count}" }]],
      },
    };
    const at = (protocol: number) =>
      new PluginManifest({
        ...base,
        protocol,
        findings: [counted],
      } as Manifest).sentenceProblems();

    expect(at(4)).toHaveLength(1);
    expect(at(4)[0]).toContain("which needs protocol 5");
    expect(at(5)).toEqual([]);
  });

  it("passes_a_command_named_for_its_kind_and_name", () => {
    expect(
      new PluginManifest(sensor()).namingProblem(`/opt/bin/${SENSE}`),
    ).toBeNull();
  });

  it("names_a_command_that_does_not_match", () => {
    expect(
      new PluginManifest(sensor()).namingProblem(
        `/opt/bin/${["recognizer", "scan", "crap"].join("-")}`,
      ),
    ).toBe(
      `the command is named ${["recognizer", "scan", "crap"].join("-")}, but a sensor called crap must be named ${["recognizer", "sense", "crap"].join("-")}`,
    );
  });

  it("passes_the_current_protocol", () => {
    expect(
      new PluginManifest({ ...sensor(), protocol: 3 }).protocolProblem(3),
    ).toBeNull();
  });

  it("warns_on_the_previous_protocol", () => {
    const manifest = { ...sensor(), protocol: 2 };
    const problem = new PluginManifest(manifest).protocolProblem(3);

    expect(problem).toEqual({
      severity: "warn",
      reason: `crap speaks protocol 2, the previous one (current is 3); upgrade it: ${manifest.install}`,
    });
    expect(
      new PluginManifest({ ...sensor(), protocol: 1 }).protocolProblem(2)
        ?.severity,
    ).toBe("warn");
  });

  it("fails_an_unsupported_protocol", () => {
    const manifest = { ...sensor(), protocol: 1 };

    expect(new PluginManifest(manifest).protocolProblem(3)).toEqual({
      severity: "fail",
      reason: `crap speaks protocol 1, which this recognizer (protocol 3) does not support; fix: ${manifest.install}`,
    });
    expect(
      new PluginManifest({ ...sensor(), protocol: 0 }).protocolProblem(1)
        ?.severity,
    ).toBe("fail");
  });

  it("folder granularity needs protocol 6", () => {
    const withFolder = (protocol: number) =>
      new PluginManifest({
        ...sensor(),
        protocol,
        metrics: [{ name: "folder_modules", granularity: "folder" }],
      } as Manifest);

    expect(withFolder(5).folderGranularityProblem()).toBe(
      "folder_modules declares folder granularity, which needs protocol 6",
    );
    expect(withFolder(6).folderGranularityProblem()).toBeNull();
    expect(
      new PluginManifest({
        ...sensor(),
        protocol: 5,
        metrics: [
          { name: "a", granularity: "module" },
          { name: "b", granularity: "member" },
        ],
      } as Manifest).folderGranularityProblem(),
    ).toBeNull();
  });

  it("prefixes_each_sentence_problem_with_its_finding_kind", () => {
    const base = sensor();
    const good = (base.findings ?? [])[0] as NonNullable<
      Manifest["findings"]
    >[number];
    const bad = {
      ...good,
      kind: "broken",
      sentence: {
        requires: [],
        parts: [[{ text: "{evidence.measures.complexity|nope}" }]],
      },
    };
    const problems = new PluginManifest({
      ...base,
      findings: [good, bad],
    } as Manifest).sentenceProblems();

    expect(problems).toHaveLength(1);
    expect(problems[0]).toBe(
      "broken: slot {evidence.measures.complexity|nope} has the unknown format nope",
    );
  });

  it("names_a_grammar_with_no_vocabulary_and_one_with_no_fields", () => {
    const manifest = {
      ...scanner(),
      languages: [
        {
          grammars: [
            { name: "alpha" },
            { name: "beta", vocabulary: {} },
            { name: "gamma", vocabulary: { fields: {} } },
          ],
        },
      ],
    } as unknown as Manifest;
    const problems = new PluginManifest(manifest).grammarProblems();

    expect(problems).toHaveLength(2);
    expect(problems[0]).toBe(
      "grammar alpha publishes no vocabulary, so its comments and literals enter fingerprints and no function shape is trivial",
    );
    expect(problems[1]).toBe(
      "grammar beta publishes no fields declaration, so it is unknown whether a function can be named or operator-based complexity counted",
    );
  });

  it("reports_limit_problems", () => {
    const expectOne = (manifest: Manifest, message: string) => {
      const problems = new PluginManifest(manifest).limitProblems();

      expect(problems).toHaveLength(1);
      expect(problems[0]).toBe(message);
    };

    expectOne(
      withSettings(
        [{ key: "x", type: "number", limit: { metric: "complexity" } }],
        { kind: "scanner" },
      ),
      "x: only a sensor may declare a limit",
    );
    expectOne(
      withSettings([
        {
          key: "x",
          type: "number",
          limit: { metric: "ghost", direction: "above" },
        },
      ]),
      "x: limit metric ghost is not a metric of crap",
    );
    expectOne(
      withSettings([
        {
          key: "<metric>.above",
          type: "number",
          limit: { metric: "<other>", direction: "above" },
        },
      ]),
      "<metric>.above: limit metric <other> is not the key's own placeholder",
    );
    expectOne(
      withSettings([
        {
          key: "x",
          type: "number",
          limit: { metric: "complexity", severity: "mode" },
        },
        { key: "mode", type: "number" },
      ]),
      "x: limit severity mode is not an enum setting of crap",
    );
    expectOne(
      withSettings([{ key: "plain", type: "number", labels: {} }]),
      "plain: labels needs a key with a placeholder",
    );
  });

  it("reports_placeholder_problems", () => {
    const expectOne = (manifest: Manifest, message: string) => {
      const problems = new PluginManifest(manifest).placeholderProblems();

      expect(problems).toHaveLength(1);
      expect(problems[0]).toBe(message);
    };
    const labelled = { key: "<name>.above", type: "number", label: "L" };

    expectOne(
      withSettings([labelled], {
        placeholders: { name: { pattern: "(", description: "d" } },
        suite_keys: undefined,
      }),
      "name: pattern does not compile",
    );
    expectOne(
      withSettings([labelled], { placeholders: {} }),
      "<name>.above: uses the placeholder <name> that the manifest does not declare",
    );
    expectOne(
      withSettings([{ key: "plain", type: "number", label: "L" }], {
        placeholders: { name: { pattern: "^.+$", description: "d" } },
      }),
      "name: declared but no key uses it",
    );
    expectOne(
      withSettings([{ key: "plain", type: "number" }], {
        placeholders: {},
      }),
      "crap: publishes settings but none has a label or labels, so it gets no Settings pane",
    );
    expectOne(
      withSettings([{ ...labelled, labels: { "bad value": "x" } }], {
        placeholders: { name: { values: ["ok"], description: "d" } },
      }),
      "<name>.above: labels entry bad value does not match <name>",
    );
  });

  it("reports_nothing_for_the_committed_sensor_example", () => {
    const manifest = new PluginManifest(sensor());

    expect(manifest.sentenceProblems()).toEqual([]);
    expect(manifest.grammarProblems()).toEqual([]);
    expect(manifest.limitProblems()).toEqual([]);
    expect(manifest.placeholderProblems()).toEqual([]);
    expect(manifest.namingProblem(SENSE)).toBeNull();
  });

  describe("run", () => {
    const target = { repository: "/repo", commit: "abc" };
    const describer = () => example("describer.json");
    const noModel = () => ({ ...describer(), settings: [] }) as Manifest;
    const events = (...values: object[]) =>
      new PluginEvents(
        values
          .map((value) => `recognizer-event ${JSON.stringify(value)}`)
          .join("\n"),
        () => true,
        (text) => new FakeDocumentValidators().parse(text),
      );
    const start = { event: "start", unit: "files", total: 2 };
    const progress = (done: number) => ({
      event: "progress",
      unit: "files",
      done,
      total: 2,
    });
    const killed = { started: true, status: 143, stdout: "", stderr: "" };
    const valid = (document: Record<string, unknown>): LeftDocument => ({
      state: "valid",
      document,
    });
    const never = (): LeftDocument => {
      throw new Error("the document was read");
    };

    const WORDS = ["run", "--model", "{model}", "{request}"];

    it("builds_the_scanner_run_arguments", () => {
      expect(
        new PluginManifest(scanner()).runArguments(
          target,
          "/out",
          undefined,
          WORDS,
        ),
      ).toEqual(["run", "/repo", "--output", "/out", "--commit", "abc"]);
    });

    it("builds_the_sensor_run_arguments", () => {
      expect(
        new PluginManifest(sensor()).runArguments(
          target,
          "/out",
          undefined,
          WORDS,
        ),
      ).toEqual([
        "run",
        "--repository",
        "/repo",
        "--commit",
        "abc",
        "--output",
        "/out",
      ]);
    });

    it("builds_the_describer_run_arguments_from_the_published_model", () => {
      const args = new PluginManifest(describer()).runArguments(
        target,
        "/out",
        "req.json",
        WORDS,
      );

      expect(args?.slice(0, 2)).toEqual(["run", "--model"]);
      expect(args?.[3]).toBe("req.json");
    });

    it("describer check arguments come from the published defaults", () => {
      const manifest = describer();
      const effort = { key: "effort", scope: "machine", default: "low" };

      expect(
        new PluginManifest({
          ...manifest,
          settings: [...manifest.settings, effort],
        }).runArguments(target, "/out", "req.json", [
          "run",
          "--model",
          "{model}",
          "--effort",
          "{effort}",
          "{request}",
        ]),
      ).toEqual([
        "run",
        "--model",
        (manifest.settings[0] as { default: string }).default,
        "--effort",
        "low",
        "req.json",
      ]);
      expect(
        new PluginManifest(describer()).noDefaultProblem("req.json", [
          "run",
          "{effort}",
        ]),
      ).toBe("the manifest publishes no effort default to check with");
    });

    it("has_no_run_arguments_for_a_describer_without_a_request_or_a_model", () => {
      expect(
        new PluginManifest(describer()).runArguments(
          target,
          "/out",
          undefined,
          WORDS,
        ),
      ).toBeNull();
      expect(
        new PluginManifest(noModel()).runArguments(
          target,
          "/out",
          "req.json",
          WORDS,
        ),
      ).toBeNull();
    });

    it("refuses_a_describer_with_a_request_and_no_published_model", () => {
      expect(
        new PluginManifest(noModel()).noDefaultProblem("req.json", WORDS),
      ).toBe("the manifest publishes no model default to check with");
    });

    it("does_not_refuse_the_other_describer_and_non_describer_cases", () => {
      expect(
        new PluginManifest(noModel()).noDefaultProblem(undefined, WORDS),
      ).toBeNull();
      expect(
        new PluginManifest(describer()).noDefaultProblem("req.json", WORDS),
      ).toBeNull();
      expect(
        new PluginManifest(sensor()).noDefaultProblem("req.json", WORDS),
      ).toBeNull();
    });

    it("limits_a_run_by_its_time_limit_unless_it_is_long_running", () => {
      const base = sensor();

      expect(
        new PluginManifest({
          ...base,
          long_running: false,
          time_limit_seconds: 30,
        }).runLimitMs(),
      ).toBe(30_000);
      expect(
        new PluginManifest({
          ...base,
          long_running: true,
          time_limit_seconds: 30,
        }).runLimitMs(),
      ).toBe(600_000);
      expect(
        new PluginManifest({
          ...base,
          long_running: false,
          time_limit_seconds: undefined,
        }).runLimitMs(),
      ).toBe(600_000);
    });

    it("warns_that_a_run_finished_before_it_could_be_stopped", () => {
      const early = {
        status: "warn",
        reason: "finished before it could be stopped",
      };
      const manifest = new PluginManifest(sensor());

      expect(manifest.stopVerdict(killed, false, never, events())).toEqual(
        early,
      );
      expect(
        manifest.stopVerdict({ ...killed, status: 0 }, true, never, events()),
      ).toEqual(early);
    });

    it("passes_a_describer_stop_without_reading_the_document", () => {
      expect(
        new PluginManifest(describer()).stopVerdict(
          killed,
          true,
          never,
          events(),
        ),
      ).toEqual({ status: "ok" });
    });

    it("passes_a_stop_with_no_document_left", () => {
      expect(
        new PluginManifest(sensor()).stopVerdict(
          killed,
          true,
          () => ({ state: "absent" }),
          events(),
        ),
      ).toEqual({ status: "ok" });
    });

    it("fails_a_stop_whose_document_is_invalid", () => {
      expect(
        new PluginManifest(sensor()).stopVerdict(
          killed,
          true,
          () => ({ state: "invalid", message: "bad" }),
          events(),
        ),
      ).toEqual({
        status: "fail",
        reason: "the document left after SIGTERM is invalid: bad",
      });
    });

    it("passes_a_stopped_or_partial_sensor_document", () => {
      const manifest = new PluginManifest(sensor());

      for (const document of [{ stopped: true }, { partial: true }]) {
        expect(
          manifest.stopVerdict(killed, true, () => valid(document), events()),
        ).toEqual({ status: "ok" });
      }
    });

    it("passes_a_scanner_document_without_stopped_or_partial", () => {
      expect(
        new PluginManifest(scanner()).stopVerdict(
          killed,
          true,
          () => valid({}),
          events(),
        ),
      ).toEqual({ status: "ok" });
    });

    it("warns_on_a_complete_sensor_document_that_reached_the_start_total", () => {
      expect(
        new PluginManifest(sensor()).stopVerdict(
          killed,
          true,
          () => valid({}),
          events(start, progress(2)),
        ),
      ).toEqual({
        status: "warn",
        reason: "finished before it could be stopped",
      });
    });

    it("fails_on_a_complete_sensor_document_short_of_the_start_total", () => {
      expect(
        new PluginManifest(sensor()).stopVerdict(
          killed,
          true,
          () => valid({}),
          events(start, progress(1)),
        ),
      ).toEqual({
        status: "fail",
        reason:
          "the document left after SIGTERM is complete, but the run had not reported all its work",
      });
    });

    it("builds_run_arguments_over_the_committed_examples", () => {
      expect(
        new PluginManifest(scanner()).runArguments(
          target,
          "/o",
          undefined,
          WORDS,
        ),
      ).not.toBeNull();
      expect(
        new PluginManifest(sensor()).runArguments(
          target,
          "/o",
          undefined,
          WORDS,
        ),
      ).not.toBeNull();
      expect(
        new PluginManifest(describer()).runArguments(
          target,
          "/o",
          undefined,
          WORDS,
        ),
      ).toBeNull();
    });
  });
});
