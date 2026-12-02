import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import type { SurveyRequestInput } from "../services/setup-survey.service.js";

export interface SurveySetup {
  execute(input: SurveyRequestInput): Promise<Survey>;
}
