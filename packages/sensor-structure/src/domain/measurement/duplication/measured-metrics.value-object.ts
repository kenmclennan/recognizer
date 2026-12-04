import type { SensorFindingsHeader, StructureSettings } from "@recognizer/core";

export class MeasuredMetrics {
  constructor(private readonly document: SensorFindingsHeader) {}

  duplicationMeasured(): boolean {
    return this.document.settings.duplication !== undefined;
  }

  duplicationUnmeasured(settings: StructureSettings): boolean {
    return settings.duplication !== false && !this.duplicationMeasured();
  }

  complexityUnmeasured(settings: StructureSettings): boolean {
    return (
      settings.warnings.complexity &&
      this.document.settings.complexity_limit === undefined
    );
  }
}
