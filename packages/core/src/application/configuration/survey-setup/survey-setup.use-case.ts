import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import {
  SetupSurveyService,
  type SurveyRequestInput,
} from "../services/setup-survey.service.js";
import type { SurveySetup } from "./survey-setup.port.js";

export class SurveySetupUseCase implements SurveySetup {
  constructor(private readonly ports: ConfigurationPorts) {}

  execute(input: SurveyRequestInput): Promise<Survey> {
    return new SetupSurveyService(this.ports).survey(input);
  }
}
