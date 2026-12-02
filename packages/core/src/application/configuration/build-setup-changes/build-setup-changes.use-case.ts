import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import {
  type BuiltChanges,
  SetupChanges,
} from "../../../domain/configuration/setup-changes.value-object.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import { SetupSurveyService } from "../services/setup-survey.service.js";
import type {
  BuildSetupChanges,
  BuildSetupChangesInput,
} from "./build-setup-changes.port.js";

export class BuildSetupChangesUseCase implements BuildSetupChanges {
  constructor(private readonly ports: ConfigurationPorts) {}

  async execute({
    root,
    choices,
    scan,
  }: BuildSetupChangesInput): Promise<{ survey: Survey; built: BuiltChanges }> {
    const survey = await new SetupSurveyService(this.ports).survey({
      root,
      ...(scan === undefined ? {} : { scan }),
    });

    return { survey, built: SetupChanges.of(survey).build(choices) };
  }
}
