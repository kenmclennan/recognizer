import type {
  ExtractOutcome,
  ExtractScansInput,
} from "../../../domain/scanning/extraction-request.value-object.js";
import type { SyncScanners } from "../../../domain/scanning/scanners.port.js";
import {
  type ExtractionPorts,
  ExtractionProcessService,
} from "../services/extraction-process.service.js";
import type { ExtractScansSync } from "./extract-scans-sync.port.js";

export class ExtractScansSyncUseCase implements ExtractScansSync {
  private readonly process: ExtractionProcessService;

  constructor(
    private readonly ports: ExtractionPorts & { scanners: SyncScanners },
  ) {
    this.process = new ExtractionProcessService(ports);
  }

  extract(input: ExtractScansInput): ExtractOutcome {
    const steps = this.process.steps(input);
    let step = steps.next();

    while (!step.done) {
      step = steps.next(this.ports.scanners.extract(step.value));
    }

    return step.value;
  }
}
