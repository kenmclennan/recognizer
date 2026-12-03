import {
  type ScanOutcome,
  ScanOutcomes,
} from "../../../domain/run/scan-outcome.value-object.js";
import type { ScanRequest } from "../../../domain/run/scan-request.value-object.js";
import type { ScanFlowService } from "../scan-flow.service.js";
import type { FlowContextService } from "./flow-context.service.js";

export class AsyncDriverService {
  constructor(private readonly scanFlow: ScanFlowService) {}

  async drive(
    request: ScanRequest,
    ctx: FlowContextService,
  ): Promise<ScanOutcome> {
    const flow = this.scanFlow.flow(request, ctx);

    try {
      let step = flow.next();

      while (!step.done) {
        if (step.value.kind === "extract") {
          let answer: unknown;
          let failure: unknown;

          try {
            answer = await step.value.invoke();
          } catch (error) {
            failure = error ?? new Error("scanner failed");
          }

          step =
            failure === undefined ? flow.next(answer) : flow.throw(failure);
        } else {
          step = flow.next(await step.value.invoke());
        }
      }

      return ctx.stopped ? { status: "stopped" } : step.value;
    } catch (error) {
      return ctx.stopped
        ? { status: "stopped" }
        : ScanOutcomes.ofError(error).outcome;
    } finally {
      flow.return({ status: "stopped" });
    }
  }
}
