import type { SetupRunId } from "./setup-run-id.value-object.js";
import type { SetupSurvey } from "./setup-survey.value-object.js";

export type HeldSurvey =
  | { readonly held: true; readonly survey: SetupSurvey }
  | { readonly held: false };

export interface SetupSurveyRepository {
  find(run: SetupRunId): HeldSurvey;
  put(run: SetupRunId, survey: SetupSurvey): void;
}
