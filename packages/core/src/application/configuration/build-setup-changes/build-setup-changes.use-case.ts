import {
  type BuiltChanges,
  SetupChanges,
} from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  BuildSetupChanges,
  BuildSetupChangesInput,
} from "./build-setup-changes.port.js";

export class BuildSetupChangesUseCase implements BuildSetupChanges {
  execute({ survey, choices }: BuildSetupChangesInput): BuiltChanges {
    return SetupChanges.of(survey).build(choices);
  }
}
