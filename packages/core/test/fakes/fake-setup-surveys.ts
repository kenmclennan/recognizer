import type {
  HeldSurvey,
  SetupRunId,
  SetupSurvey,
  SetupSurveyRepository,
} from "../../src/index.js";

export class FakeSetupSurveys implements SetupSurveyRepository {
  readonly surveys = new Map<string, SetupSurvey>();

  find(run: SetupRunId): HeldSurvey {
    const survey = this.surveys.get(run.value);

    return survey === undefined ? { held: false } : { held: true, survey };
  }

  put(run: SetupRunId, survey: SetupSurvey): void {
    for (const [held, other] of this.surveys) {
      if (other.sameRepositoryAs(survey)) {
        this.surveys.delete(held);
      }
    }

    this.surveys.set(run.value, survey);
  }
}
