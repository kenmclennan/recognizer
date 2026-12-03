import { HeldSetupSurvey } from "../../../domain/configuration/held-setup-survey.value-object.js";
import { Rehearsal } from "../../../domain/configuration/rehearsal.value-object.js";
import { SetupChanges } from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  PreviewSetup,
  PreviewSetupInput,
  PreviewSetupPorts,
  SetupPreviewOutcome,
} from "./preview-setup.port.js";

export class PreviewSetupUseCase implements PreviewSetup {
  constructor(private readonly ports: PreviewSetupPorts) {}

  execute(input: PreviewSetupInput): SetupPreviewOutcome {
    const held = HeldSetupSurvey.of(
      this.ports.surveys.find(input.run),
      input.run,
      input.root,
    );
    const survey = held.survey();

    if (survey === null) {
      return { status: "refused", reason: held.refusal() };
    }

    const { changes, dropped } = SetupChanges.of(survey).build(input.choices);

    return {
      status: "ok",
      changes,
      dropped,
      rehearsal: Rehearsal.of(survey).changes(changes),
    };
  }
}
