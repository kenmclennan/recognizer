import { PolicyCheck } from "../../domain/analysis/policy-check.value-object.js";
import type { PolicyRule } from "../../domain/analysis/policy-rule.value-object.js";
import { Library } from "../../domain/dependency.js";
import type { Repository } from "../../domain/repository.js";

export interface ModuleMetrics {
  id: string;
  kind: "module" | "package" | "interface";
  fan_in: number;
  fan_out: number;
  afferent: number;
  efferent: number;
  instability: number | null;
  abstractness: 0 | 1;
}

export interface ModuleAnalysis {
  metrics: ModuleMetrics[];
}

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function measureModules(
  repository: Repository,
  policy: readonly PolicyRule[] | null = null,
): ModuleAnalysis {
  const { edges, ids } = new PolicyCheck(repository, policy).keptGraph();
  const kinds = new Map<string, ModuleMetrics["kind"]>();

  for (const file of repository.files) {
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

  const sorted = [...ids].sort(byCodeUnit);

  const metrics = sorted.map((id): ModuleMetrics => {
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

  return { metrics };
}
