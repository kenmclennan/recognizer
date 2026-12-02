import type { SetupDoctorReport } from "../../../domain/configuration/configuration-ports.port.js";
import type { Survey } from "../../../domain/configuration/setup-survey.value-object.js";
import type { Repository } from "../../../domain/repository.js";

export type DoctorRead =
  | { status: "ok"; report: SetupDoctorReport }
  | { status: "unavailable"; reason: string };

export type SetupRead =
  | { status: "ok"; survey: Survey; doctor: DoctorRead }
  | { status: "unavailable"; reason: string };

export interface ReadSetupInput {
  root: string;
  extract: boolean;
  onLine: (line: string) => void;
  scan?: Repository;
}

export interface ReadSetup {
  execute(input: ReadSetupInput): Promise<SetupRead>;
}
