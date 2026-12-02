import {
  type ScanOutcome,
  ScanOutcomes,
} from "../../../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../../../domain/run/scan-request.value-object.js";
import type { ScanFlowService } from "../scan-flow.service.js";
import type { FlowContextService } from "./flow-context.service.js";

export class SyncDriverService {
  constructor(private readonly scanFlow: ScanFlowService) {}

  driveSync(request: ScanRequest, ctx: FlowContextService): ScanOutcome {
    const flow = this.scanFlow.flow(request, ctx);

    try {
      let step = flow.next();

      while (!step.done) {
        const { kind, invoke } = step.value;

        if (kind === "describe" || kind === "sense") {
          throw new Error("a synchronous scan cannot describe or sense");
        }

        if (kind === "extract") {
          let answer: unknown;
          let failure: unknown;

          try {
            answer = invoke();
          } catch (error) {
            failure = error ?? new Error("scanner failed");
          }

          step =
            failure === undefined ? flow.next(answer) : flow.throw(failure);

          continue;
        }

        step = flow.next(invoke());
      }

      return step.value;
    } catch (error) {
      return ScanOutcomes.ofError(error).outcome;
    }
  }
}
