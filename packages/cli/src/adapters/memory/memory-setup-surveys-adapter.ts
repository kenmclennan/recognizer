import type {
  HeldSurvey,
  SetupRunId,
  SetupSurveyRepository,
  Survey,
} from "@recognizer/core";

export class MemorySetupSurveysAdapter implements SetupSurveyRepository {
  private readonly surveys = new Map<string, Survey>();

  find(run: SetupRunId): HeldSurvey {
    const survey = this.surveys.get(run.value);

    return survey === undefined ? { held: false } : { held: true, survey };
  }

  put(run: SetupRunId, survey: Survey): void {
    for (const [held, other] of this.surveys) {
      if (other.repository === survey.repository) {
        this.surveys.delete(held);
      }
    }

    this.surveys.set(run.value, survey);
  }
}
