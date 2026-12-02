import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities-repository.js";
import type { RunLogRepository } from "../../../domain/run-log-repository.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { Confirm } from "../ports/confirm.js";
import type { Describer } from "../ports/describer.js";

export interface DescribingPorts {
  describer: Describer;
  confirm: Confirm;
  clock: Clock;
  responsibilities: ResponsibilitiesRepository;
  runLog: RunLogRepository;
}
