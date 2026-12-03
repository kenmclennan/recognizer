import type { Repository } from "../repository.js";
import type { StoredOverlay } from "./findings.repository.js";
import type { Overlay } from "./reported-overlay.value-object.js";

export type MetricValue = number | boolean | null;

export interface CouplingRow {
  readonly id: string;
  readonly kind?: "module" | "package" | "interface";
  readonly [metric: string]: MetricValue | string | undefined;
}

export interface Coupling {
  readonly modules: CouplingRow[] | null;
  readonly folders: CouplingRow[] | null;
}

export type FreshOverlay = (overlay: Overlay) => boolean;

interface Declared {
  readonly name: string;
  readonly values: Record<string, number | boolean>;
}

export class CouplingMetrics {
  private static readonly RESERVED = ["id", "kind"];

  private readonly overlays: readonly Overlay[];

  constructor(
    stored: readonly StoredOverlay[],
    private readonly repository: Repository,
    fresh: FreshOverlay,
    private readonly say: (line: string) => void,
  ) {
    this.overlays = stored.flatMap((entry) =>
      entry.status === "read" && fresh(entry.overlay) ? [entry.overlay] : [],
    );
  }

  coupling(): Coupling {
    const kinds = new Map<string, CouplingRow["kind"]>();

    for (const file of this.repository.files) {
      kinds.set(file.path, file.kind === "source" ? "module" : file.kind);
    }

    return {
      modules: this.rowsOf(
        this.declaredAt("module"),
        (id) => kinds.get(id) ?? "module",
      ),
      folders: this.rowsOf(this.declaredAt("folder"), null),
    };
  }

  private declaredAt(granularity: "module" | "folder"): Declared[] {
    const declared: Declared[] = [];

    for (const overlay of this.overlays) {
      for (const metric of overlay.metrics) {
        if (metric.granularity !== granularity) {
          continue;
        }

        if (CouplingMetrics.RESERVED.includes(metric.name)) {
          this.say(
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

  private rowsOf(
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

    return [...ids]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((id) => ({
        id,
        ...(kindOf === null ? {} : { kind: kindOf(id) }),
        ...Object.fromEntries(
          declared.map((one) => [one.name, one.values[id] ?? null]),
        ),
      }));
  }
}
