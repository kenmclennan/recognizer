import type {
  DroppedRunner,
  PlannedChange,
  SetupChoices,
} from "../../../domain/configuration/setup-changes.value-object.js";
import type { SetupRunId } from "../../../domain/configuration/setup-run-id.value-object.js";
import type { SetupSurveyRepository } from "../../../domain/configuration/setup-survey.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface PreviewSetupPorts {
  readonly surveys: SetupSurveyRepository;
}

export interface PreviewSetupInput {
  root: RepositoryRoot;
  run: SetupRunId;
  choices: SetupChoices;
}

export type SetupPreviewOutcome =
  | {
      status: "ok";
      changes: PlannedChange[];
      dropped: DroppedRunner[];
      rehearsal: PlannedChange[];
    }
  | { status: "refused"; reason: string };

export interface PreviewSetup {
  execute(input: PreviewSetupInput): SetupPreviewOutcome;
}
