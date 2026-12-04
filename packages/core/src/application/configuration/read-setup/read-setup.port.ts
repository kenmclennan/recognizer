import type { SetupDoctorReport } from "../../../domain/configuration/configuration-ports.port.js";
import type { SetupReadFailure } from "../../../domain/configuration/setup-read-failure.value-object.js";
import type { SetupRunId } from "../../../domain/configuration/setup-run-id.value-object.js";
import type { SetupSurvey } from "../../../domain/configuration/setup-survey.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type DoctorRead =
  | { status: "ok"; report: SetupDoctorReport }
  | { status: "unavailable"; reason: string };

export type SetupRead =
  | { status: "ok"; survey: SetupSurvey; doctor: DoctorRead | null }
  | { status: "unavailable"; failure: SetupReadFailure };

export type SetupParts = "survey" | "survey-and-doctor";

export interface ReadSetupInput {
  root: RepositoryRoot;
  parts: SetupParts;
  extract: boolean;
  onLine: (line: string) => void;
  scan?: Repository;
  run?: SetupRunId;
}

export interface ReadSetup {
  execute(input: ReadSetupInput): Promise<SetupRead>;
}
