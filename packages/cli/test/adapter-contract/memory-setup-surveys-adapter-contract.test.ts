import * as Core from "@recognizer/core";
import { describe, expect, it } from "vitest";
import * as CoreSource from "../../../core/src/index.js";
import { MemorySetupSurveysAdapter } from "../../src/adapters/memory/memory-setup-surveys-adapter.js";
import { FakeSetupSurveys, SurveyFactory } from "../support/index.js";

interface Model {
  readonly SetupRunId: { of(text: string): { readonly value: string } };
}

interface Surveys {
  find(run: { readonly value: string }): {
    held: boolean;
    survey?: unknown;
  };
  put(run: { readonly value: string }, survey: CoreSource.SetupSurvey): void;
}

function suite(title: string, make: () => Surveys, model: Model): void {
  describe(title, () => {
    it("a run never put holds no survey", () => {
      expect(make().find(model.SetupRunId.of("u1"))).toEqual({ held: false });
    });

    it("a put survey is held under an equal run", () => {
      const surveys = make();
      const survey = new SurveyFactory().of("/work/repository-1");

      surveys.put(model.SetupRunId.of("u1"), survey);

      expect(surveys.find(model.SetupRunId.of("u1"))).toEqual({
        held: true,
        survey,
      });
    });

    it("a later run's survey of the same repository replaces the earlier run's, and another repository's stays", () => {
      const surveys = make();
      const factory = new SurveyFactory();
      const other = factory.of("/work/repository-2");
      const later = factory.of("/work/repository-1");

      surveys.put(model.SetupRunId.of("u1"), factory.of("/work/repository-1"));
      surveys.put(model.SetupRunId.of("u2"), other);
      surveys.put(model.SetupRunId.of("u3"), later);

      expect(surveys.find(model.SetupRunId.of("u1"))).toEqual({ held: false });
      expect(surveys.find(model.SetupRunId.of("u2"))).toEqual({
        held: true,
        survey: other,
      });
      expect(surveys.find(model.SetupRunId.of("u3"))).toEqual({
        held: true,
        survey: later,
      });
    });
  });
}

suite(
  "SetupSurveyRepository contract (fake)",
  () => new FakeSetupSurveys(),
  CoreSource,
);

suite(
  "SetupSurveyRepository contract (real adapter)",
  () => new MemorySetupSurveysAdapter() as unknown as Surveys,
  Core,
);
