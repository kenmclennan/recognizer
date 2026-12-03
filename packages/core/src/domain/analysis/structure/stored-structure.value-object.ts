import type {
  SensorFindings,
  UnknownFiles,
} from "../../sensing/sensor-findings.value-object.js";
import {
  STRUCTURE_SENSOR_VERSION,
  type StructureSettings,
} from "../../structure-settings.js";

export interface StoredStructureContext {
  readonly commit: string;
  readonly settings: StructureSettings;
  readonly unknownFiles: UnknownFiles | null;
}

export class StoredStructure {
  constructor(private readonly document: SensorFindings) {}

  reusableFor(context: StoredStructureContext): boolean {
    const { document } = this;
    const { settings } = context;

    return (
      document.commit === context.commit &&
      !document.modified &&
      JSON.stringify(document.unknownFiles ?? null) ===
        JSON.stringify(context.unknownFiles) &&
      document.sensor.version === STRUCTURE_SENSOR_VERSION &&
      this.duplicationAgrees(settings) &&
      this.complexityAgrees(settings) &&
      JSON.stringify(this.withoutMeasured(document.settings)) ===
        JSON.stringify(this.withoutMeasured({ ...settings }))
    );
  }

  private withoutMeasured(
    settings: Record<string, unknown>,
  ): Record<string, unknown> {
    const {
      duplication: _duplication,
      complexity_limit: _complexityLimit,
      ...rest
    } = settings;

    return rest;
  }

  private complexityAgrees(settings: StructureSettings): boolean {
    const recorded = this.document.settings.complexity_limit;

    if (!settings.warnings.complexity) {
      return recorded === undefined;
    }

    return recorded === undefined || recorded === settings.complexity_limit;
  }

  private duplicationAgrees(settings: StructureSettings): boolean {
    const recorded = this.document.settings.duplication;

    if (settings.duplication === false) {
      return recorded === undefined;
    }

    return (
      recorded === undefined ||
      JSON.stringify(recorded) === JSON.stringify(settings.duplication)
    );
  }
}
