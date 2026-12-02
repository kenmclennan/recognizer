import type { StoredOverlay } from "./findings-repository.js";
import type { Overlay } from "./reported-overlay.js";
import type { Repository } from "./repository.js";

export type MetricValue = number | boolean | null;

export interface CouplingRow {
  id: string;
  kind?: "module" | "package" | "interface";
  [metric: string]: MetricValue | string | undefined;
}

export interface Coupling {
  modules: CouplingRow[] | null;
  folders: CouplingRow[] | null;
}

export type FreshOverlay = (overlay: Overlay) => boolean;

const RESERVED = ["id", "kind"];

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

interface Declared {
  name: string;
  values: Record<string, number | boolean>;
}

function declaredAt(
  overlays: Overlay[],
  granularity: "module" | "folder",
  say: (line: string) => void,
): Declared[] {
  const declared: Declared[] = [];

  for (const overlay of overlays) {
    for (const metric of overlay.metrics) {
      if (metric.granularity !== granularity) {
        continue;
      }

      if (RESERVED.includes(metric.name)) {
        say(
          `${metric.name} is reserved and cannot be a metric name: dropped from ${overlay.producer.name}\n`,
        );

        continue;
      }

      if (declared.some((one) => one.name === metric.name)) {
        continue;
      }

      declared.push({
        name: metric.name,
        values: overlay.values[metric.name] ?? {},
      });
    }
  }

  return declared;
}

function rowsOf(
  declared: Declared[],
  kindOf: ((id: string) => CouplingRow["kind"]) | null,
): CouplingRow[] | null {
  if (declared.length === 0) {
    return null;
  }

  const ids = new Set<string>();

  for (const one of declared) {
    for (const id of Object.keys(one.values)) {
      ids.add(id);
    }
  }

  return [...ids].sort(compare).map((id) => {
    const row: CouplingRow = { id };

    if (kindOf !== null) {
      row.kind = kindOf(id);
    }

    for (const one of declared) {
      row[one.name] = one.values[id] ?? null;
    }

    return row;
  });
}

export function couplingRowsOf(
  stored: StoredOverlay[],
  repository: Repository,
  fresh: FreshOverlay,
  say: (line: string) => void,
): Coupling {
  const overlays = stored.flatMap((entry) =>
    entry.status === "read" && fresh(entry.overlay) ? [entry.overlay] : [],
  );
  const kinds = new Map<string, CouplingRow["kind"]>();

  for (const file of repository.files) {
    kinds.set(file.path, file.kind === "source" ? "module" : file.kind);
  }

  return {
    modules: rowsOf(
      declaredAt(overlays, "module", say),
      (id) => kinds.get(id) ?? "module",
    ),
    folders: rowsOf(declaredAt(overlays, "folder", say), null),
  };
}
