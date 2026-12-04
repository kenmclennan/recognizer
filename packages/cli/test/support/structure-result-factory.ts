import type { Finding, Warning } from "@recognizer/core";
import type { FolderMetrics } from "../../../sensor-structure/src/domain/measurement/structure/folder-measures.value-object.js";
import type { ModuleMetrics } from "../../../sensor-structure/src/domain/measurement/structure/module-measures.value-object.js";
import type { StructureResult } from "../../../sensor-structure/src/domain/measurement/structure/structure-sensing.value-object.js";
import { STRUCTURE_SENSOR_VERSION } from "../../../sensor-structure/src/domain/measurement/structure/structure-settings.value-object.js";

export interface StructureResultParts {
  readonly findings?: readonly Finding[];
  readonly warnings?: readonly Warning[];
  readonly metrics?: readonly ModuleMetrics[];
  readonly folderMetrics?: readonly FolderMetrics[];
  readonly commit?: string;
  readonly modified?: boolean;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly inputs?: Readonly<Record<string, string>>;
}

export class StructureResultFactory {
  result(parts: StructureResultParts = {}): StructureResult {
    return {
      document: {
        sensor: { name: "structure", version: STRUCTURE_SENSOR_VERSION },
        commit: parts.commit ?? "",
        modified: parts.modified ?? false,
        settings: { ...parts.settings },
        findings: [
          ...(parts.findings ?? []),
          ...(parts.warnings ?? []).map((warning) => warning.toFinding()),
        ],
        ...(parts.inputs === undefined ? {} : { inputs: { ...parts.inputs } }),
      },
      metrics: [...(parts.metrics ?? [])],
      folder_metrics: [...(parts.folderMetrics ?? [])],
    };
  }
}
