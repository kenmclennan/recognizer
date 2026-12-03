import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type {
  SetupRunOutcome,
  TryEvent,
} from "../../../domain/configuration/setup-event.event.js";
import type { SetupStop } from "../../../domain/configuration/setup-stop.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type TryResultEvent = Extract<TryEvent, { event: "result" }>;

export interface TrySetupInput {
  root: RepositoryRoot;
  changes: PlannedChange[];
  stop?: SetupStop;
  onEvent: (event: TryEvent) => void;
}

export interface TrySetup {
  execute(input: TrySetupInput): Promise<SetupRunOutcome<TryResultEvent>>;
}
