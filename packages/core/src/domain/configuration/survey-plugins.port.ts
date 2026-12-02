import type {
  PluginAnswer,
  SurveyRequest,
} from "./survey-answer.value-object.js";

export interface SurveyPlugins {
  answers(request: SurveyRequest): Promise<PluginAnswer[]>;
}
