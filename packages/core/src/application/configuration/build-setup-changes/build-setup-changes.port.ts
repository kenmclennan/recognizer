import type {
  BuiltChanges,
  SetupChoices,
} from "../../../domain/configuration/setup-changes.value-object.js";
import type { SetupSurvey } from "../../../domain/configuration/setup-survey.value-object.js";

export interface BuildSetupChangesInput {
  survey: SetupSurvey;
  choices: SetupChoices;
}

export interface BuildSetupChanges {
  execute(input: BuildSetupChangesInput): BuiltChanges;
}
