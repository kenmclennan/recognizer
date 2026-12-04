import { SetupRunId, type SetupSurveyRepository } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { SetupChanges, type SetupSurvey } from "../../core/src/index.js";
import {
  FakeSetupSurveys,
  type ServeRoot,
  type SurveyDocument,
  SurveyFactory,
  typescriptScenario,
} from "./support/index.js";

const choices = {
  runners: [{ name: "engine" }, { name: "app" }, { name: "tauri" }],
  tools: ["cargo-llvm-cov"],
};

type Preview = {
  changes: { id: string }[];
  dropped: unknown[];
  rehearsal: { id: string }[];
};

function holding(run: string, survey: (repository: string) => SetupSurvey) {
  const surveys = new FakeSetupSurveys();
  const scenario = typescriptScenario({
    adapters: { surveys: surveys as unknown as SetupSurveyRepository },
  });

  surveys.put(SetupRunId.of(run), survey(scenario.repository));

  return { ...scenario, surveys };
}

async function surveyed(root: ServeRoot, repository: string) {
  const reply = await root.call("setup.start", {
    repository,
    action: "survey",
    extract: false,
    environment: {},
  });

  return root.outcome(reply.ok as string);
}

describe("recognizer serve: setup preview", () => {
  it("answers the changes, dropped runners and Run once list of the loom survey held for the run", async () => {
    const { root, repository } = holding("u7", (at) =>
      new SurveyFactory().of(at),
    );
    const reply = await root.call("setup.preview", {
      repository,
      run: "u7",
      choices,
    });
    const preview = reply.ok as Preview;

    expect(Object.keys(preview)).toEqual(["changes", "dropped", "rehearsal"]);
    expect(preview.changes.map((change) => change.id)).toEqual([
      "tool-cargo-llvm-cov",
      "tests-tauri",
    ]);
    expect(preview.dropped).toEqual([
      { runner: "engine", tool: "@vitest/coverage-v8" },
      { runner: "app", tool: "@vitest/coverage-v8" },
    ]);
    expect(preview.rehearsal.map((change) => change.id)).toEqual([
      "tool-cargo-llvm-cov",
      "tests-tauri",
    ]);
    expect(preview.changes).toEqual(
      SetupChanges.of(new SurveyFactory().of(repository)).build(choices)
        .changes,
    );

    await root.close();
  });

  it("answers the same preview for a survey whose checks still carry limits", async () => {
    const { root, repository, surveys } = holding("u7", (at) =>
      new SurveyFactory().of(at),
    );
    const factory = new SurveyFactory();
    const loom = factory.documentOf(repository);
    const legacy = factory.from({
      ...loom,
      checks: loom.checks.map((check, index) => ({
        ...check,
        limits:
          index === 0
            ? [
                {
                  key: "sensors.structure.warnings.long_function.limit",
                  label: "long_function",
                  default: 20,
                  current: null,
                },
              ]
            : [],
      })),
    });

    const current = await root.call("setup.preview", {
      repository,
      run: "u7",
      choices,
    });

    surveys.put(SetupRunId.of("u8"), legacy);

    const old = await root.call("setup.preview", {
      repository,
      run: "u8",
      choices,
    });

    expect((current.ok as Preview).changes).not.toEqual([]);
    expect(old.ok).toEqual(current.ok);

    await root.close();
  });

  it("previews the survey the service's own survey run held, and ignores a survey the request sends", async () => {
    const { root, repository } = typescriptScenario();
    const outcome = await surveyed(root, repository);
    const held = new SurveyFactory().from(outcome.survey as SurveyDocument);
    const sent = new SurveyFactory().of(repository);

    const reply = await root.call("setup.preview", {
      repository,
      run: outcome.run,
      survey: sent,
      choices,
    });
    const built = SetupChanges.of(held).build(choices);

    expect(reply.ok).toEqual({
      changes: built.changes,
      dropped: built.dropped,
      rehearsal: [],
    });
    expect((reply.ok as Preview).changes).not.toEqual(
      SetupChanges.of(sent).build(choices).changes,
    );

    await root.close();
  });

  it("refuses a preview for a run that holds no survey of the repository, naming the reason", async () => {
    const { root, repository } = holding("u7", () =>
      new SurveyFactory().of("/elsewhere"),
    );

    for (const run of ["u7", "u999"]) {
      const reply = await root.call("setup.preview", {
        repository,
        run,
        survey: new SurveyFactory().of(repository),
        choices,
      });

      expect(reply.ok).toBeUndefined();
      expect(reply.error).toBe(
        `no survey of this repository is held for setup run ${run}; open setup again to survey it`,
      );
    }

    await root.close();
  });

  it("refuses choices that are not an object or a request that names no run", async () => {
    const { root, repository } = holding("u7", (at) =>
      new SurveyFactory().of(at),
    );
    const cases = [
      { args: { repository, choices }, reason: "run must be" },
      {
        args: { repository, run: "u7", choices: "x" },
        reason: "choices must be an object",
      },
    ];

    for (const { args, reason } of cases) {
      const reply = await root.call("setup.preview", args);

      expect(reply.ok).toBeUndefined();
      expect(String(reply.error)).toContain(reason);
    }

    await root.close();
  });
});
