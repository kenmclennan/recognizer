import { Library } from "../../dependency.js";
import type { Repository } from "../../repository.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";

export interface ModuleMetrics {
  readonly id: string;
  readonly kind: "module" | "package" | "interface";
  readonly fan_in: number;
  readonly fan_out: number;
  readonly afferent: number;
  readonly efferent: number;
  readonly instability: number | null;
  readonly abstractness: 0 | 1;
}

export class ModuleMeasures {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null = null,
  ) {}

  metrics(): ModuleMetrics[] {
    const { edges, ids } = new PolicyCheck(
      this.repository,
      this.policy,
    ).keptGraph();
    const kinds = new Map<string, ModuleMetrics["kind"]>();

    for (const file of this.repository.files) {
      kinds.set(file.path, file.kind === "source" ? "module" : file.kind);
    }

    const internal = new Map<string, Set<string>>();
    const incoming = new Map<string, Set<string>>();

    for (const id of ids) {
      internal.set(id, new Set());
      incoming.set(id, new Set());
    }

    for (const edge of edges) {
      if (edge.from === edge.to) {
        continue;
      }

      if (Library.owns(edge.to)) {
        continue;
      }

      internal.get(edge.from)?.add(edge.to);
      incoming.get(edge.to)?.add(edge.from);
    }

    const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    return sorted.map((id): ModuleMetrics => {
      const kind = kinds.get(id) ?? "module";
      const fanIn = incoming.get(id)?.size ?? 0;
      const fanOut = internal.get(id)?.size ?? 0;
      const efferent = fanOut;
      const total = fanIn + efferent;

      return {
        id,
        kind,
        fan_in: fanIn,
        fan_out: fanOut,
        afferent: fanIn,
        efferent,
        instability:
          total === 0 ? null : Math.round((efferent / total) * 10000) / 10000,
        abstractness: kind === "interface" ? 1 : 0,
      };
    });
  }
}
