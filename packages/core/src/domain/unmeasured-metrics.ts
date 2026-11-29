import type { SensorFindingsHeader } from "./sensor-findings.js";
import type { StructureSettings } from "./structure-settings.js";

export function isDuplicationMeasured(document: SensorFindingsHeader): boolean {
  return document.settings.duplication !== undefined;
}

export function duplicationUnmeasured(
  document: SensorFindingsHeader,
  settings: StructureSettings,
): boolean {
  return settings.duplication !== false && !isDuplicationMeasured(document);
}

export function complexityUnmeasured(
  document: SensorFindingsHeader,
  settings: StructureSettings,
): boolean {
  return (
    settings.warnings.complexity &&
    document.settings.complexity_limit === undefined
  );
}
