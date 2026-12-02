import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";
import type { Scanners } from "../../../domain/scanning/scanners.port.js";
import {
  type ExtractionPorts,
  ExtractionProcessService,
} from "../services/extraction-process.service.js";
import type { ExtractScans } from "./extract-scans.port.js";

export class ExtractScansUseCase implements ExtractScans {
  private readonly process: ExtractionProcessService;

  constructor(
    private readonly ports: ExtractionPorts & { scanners: Scanners },
  ) {
    this.process = new ExtractionProcessService(ports);
  }

  async extract(input: ExtractScansInput): Promise<ExtractOutcome> {
    const steps = this.process.steps(input);
    let step = steps.next();

    while (!step.done) {
      step = steps.next(await this.ports.scanners.extract(step.value));
    }

    return step.value;
  }
}
