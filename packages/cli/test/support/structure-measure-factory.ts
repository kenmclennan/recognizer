import type { FolderMetrics } from "../../../sensor-structure/src/domain/measurement/structure/folder-measures.value-object.js";
import type { ModuleMetrics } from "../../../sensor-structure/src/domain/measurement/structure/module-measures.value-object.js";

export class StructureMeasureFactory {
  private built = 0;

  module(overrides: Partial<ModuleMetrics> = {}): ModuleMetrics {
    return {
      id: `src/module_${this.next()}.py`,
      kind: "module",
      fan_in: 0,
      fan_out: 0,
      afferent: 0,
      efferent: 0,
      instability: null,
      abstractness: 0,
      ...overrides,
    };
  }

  folder(overrides: Partial<FolderMetrics> = {}): FolderMetrics {
    return {
      id: `src/folder_${this.next()}`,
      modules: 1,
      afferent: 0,
      efferent: 0,
      instability: null,
      exported_members: 0,
      abstract_members: 0,
      abstractness: null,
      distance: null,
      ...overrides,
    };
  }

  private next(): number {
    this.built += 1;

    return this.built;
  }
}
