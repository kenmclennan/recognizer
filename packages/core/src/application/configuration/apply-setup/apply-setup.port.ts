import type { SetupDoctorReport } from "../../../domain/configuration/configuration-ports.port.js";
import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  ApplyEvent,
  SetupEntry,
  SetupRunOutcome,
} from "../../../domain/configuration/setup-event.event.js";
import type { SetupStop } from "../../../domain/configuration/setup-stop.port.js";

export type SetupApplyEvent = ApplyEvent<SetupDoctorReport>;

export type ApplyResultEvent = Extract<SetupApplyEvent, { event: "result" }>;

export interface ApplySetupInput {
  root: string;
  changes: PlannedChange[];
  stop?: SetupStop;
  onEvent: (event: SetupApplyEvent) => void;
  onEntry?: (entry: SetupEntry) => void;
}

export interface ApplySetup {
  execute(input: ApplySetupInput): Promise<SetupRunOutcome<ApplyResultEvent>>;
}
