import type {
  BuiltChanges,
  SetupChoices,
} from "../../../domain/configuration/setup-changes.value-object.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import type { Repository } from "../../../domain/repository.js";

export interface BuildSetupChangesInput {
  root: string;
  choices: SetupChoices;
  scan?: Repository;
}

export interface BuildSetupChanges {
  execute(
    input: BuildSetupChangesInput,
  ): Promise<{ survey: Survey; built: BuiltChanges }>;
}
