import { describe, expect, it } from "vitest";
import {
  PreviewSetupUseCase,
  Rehearsal,
  RepositoryRoot,
  SetupChanges,
  SetupRunId,
} from "../../src/index.js";
import { SurveyFactory } from "./survey-factory.js";
import { ROOT, worldOf } from "./world.js";

const choices = {
  runners: [{ name: "engine" }, { name: "app" }, { name: "tauri" }],
  tools: ["cargo-llvm-cov"],
};

const ask = {
  root: RepositoryRoot.of(ROOT),
  run: SetupRunId.of("u1"),
  choices,
};

describe("previewSetup", () => {
  it("builds the changes, dropped runners and rehearsal from the survey held for the run", () => {
    const world = worldOf();
    const survey = new SurveyFactory().of(ROOT);

    world.fakes.setupSurveys.put(ask.run, survey);

    const built = SetupChanges.of(survey).build(choices);

    expect(new PreviewSetupUseCase(world.ports).execute(ask)).toEqual({
      status: "ok",
      changes: built.changes,
      dropped: built.dropped,
      rehearsal: Rehearsal.of(survey).changes(built.changes),
    });
  });

  it("refuses a run that holds no survey, or holds another repository's", () => {
    const world = worldOf();

    world.fakes.setupSurveys.put(
      SetupRunId.of("u2"),
      new SurveyFactory().of("/work/elsewhere"),
    );

    for (const run of ["u1", "u2"]) {
      expect(
        new PreviewSetupUseCase(world.ports).execute({
          ...ask,
          run: SetupRunId.of(run),
        }),
      ).toEqual({
        status: "refused",
        reason: `no survey of this repository is held for setup run ${run}; open setup again to survey it`,
      });
    }
  });
});
