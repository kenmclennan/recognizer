import type { Repository } from "@recognizer/core";
import type { FolderMetrics } from "./domain/measurement/structure/folder-measures.value-object.js";
import type { ModuleMetrics } from "./domain/measurement/structure/module-measures.value-object.js";
import { overlayMetrics } from "./manifest.js";

export type OverlayValues = Record<string, Record<string, number>>;

export interface OverlayMeasures {
  complexity: Record<string, number> | null;
  functionLength: Record<string, number>;
  duplication: Record<string, number> | null;
  modules: readonly ModuleMetrics[];
  folders: readonly FolderMetrics[];
}

function put(
  values: OverlayValues,
  metric: string,
  id: string,
  value: number | null,
): void {
  if (value === null) {
    return;
  }

  const held = values[metric] ?? {};

  held[id] = value;
  values[metric] = held;
}

export function overlayValues(measures: OverlayMeasures): OverlayValues {
  const values: OverlayValues = {};

  if (measures.complexity !== null) {
    values.complexity = { ...measures.complexity };
  }

  values.function_length = { ...measures.functionLength };

  if (measures.duplication !== null) {
    values.duplication = { ...measures.duplication };
  }

  for (const module of measures.modules) {
    put(values, "afferent", module.id, module.afferent);
    put(values, "efferent", module.id, module.efferent);
    put(values, "instability", module.id, module.instability);
    put(values, "abstractness", module.id, module.abstractness);
  }

  for (const folder of measures.folders) {
    put(values, "folder_modules", folder.id, folder.modules);
    put(values, "folder_afferent", folder.id, folder.afferent);
    put(values, "folder_efferent", folder.id, folder.efferent);
    put(values, "folder_instability", folder.id, folder.instability);
    put(values, "folder_exported_members", folder.id, folder.exported_members);
    put(values, "folder_abstract_members", folder.id, folder.abstract_members);
    put(values, "folder_abstractness", folder.id, folder.abstractness);
    put(values, "folder_distance", folder.id, folder.distance);
  }

  return Object.fromEntries(
    Object.entries(values).map(([metric, byId]) => [
      metric,
      Object.fromEntries(
        Object.entries(byId).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      ),
    ]),
  );
}

function moduleOfKey(key: string): string {
  const at = key.indexOf("::");

  return at === -1 ? key : key.slice(0, at);
}

export function overlayInputs(
  repository: Repository,
  values: OverlayValues,
): Record<string, string> {
  const hashes = repository.scannedHashes();
  const owners = new Set(
    Object.values(values).flatMap((byId) => Object.keys(byId).map(moduleOfKey)),
  );
  const inputs: Record<string, string> = {};

  for (const module of [...owners].sort()) {
    const hash = hashes.get(module);

    if (hash !== undefined) {
      inputs[module] = hash;
    }
  }

  return inputs;
}

export function overlayDocument(
  name: string,
  version: string,
  commit: string,
  modified: boolean,
  values: OverlayValues,
  inputs: Record<string, string>,
) {
  return {
    overlay_version: 2,
    commit,
    modified,
    producer: { name, version },
    inputs,
    metrics: overlayMetrics(),
    values,
  };
}
