import type { SetupDoctorReport } from "../../../domain/configuration/configuration-ports.port.js";
import type { SetupRunId } from "../../../domain/configuration/setup-run-id.value-object.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type DoctorRead =
  | { status: "ok"; report: SetupDoctorReport }
  | { status: "unavailable"; reason: string };

export type SetupRead =
  | { status: "ok"; survey: Survey; doctor: DoctorRead }
  | { status: "unavailable"; reason: string };

export interface ReadSetupInput {
  root: RepositoryRoot;
  extract: boolean;
  onLine: (line: string) => void;
  scan?: Repository;
  run?: SetupRunId;
}

export interface ReadSetup {
  execute(input: ReadSetupInput): Promise<SetupRead>;
}
