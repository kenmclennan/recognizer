import type { SetupRunId } from "./setup-run-id.value-object.js";
import type { Survey } from "./setup-survey.value-object.js";

export type HeldSurvey =
  | { readonly held: true; readonly survey: Survey }
  | { readonly held: false };

export interface SetupSurveyRepository {
  find(run: SetupRunId): HeldSurvey;
  put(run: SetupRunId, survey: Survey): void;
}
