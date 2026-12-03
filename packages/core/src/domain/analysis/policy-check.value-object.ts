import { type Dependency, Library } from "../dependency.js";
import type { Repository } from "../repository.js";
import { sealedGroups } from "../sealed-hierarchy.js";
import { strongComponents } from "../strong-components.js";
import { type PolicyRule, PolicyRules } from "./policy-rule.value-object.js";
import { Violation, type ViolationDependency } from "./violation.entity.js";
import { Warning } from "./warning.entity.js";

export interface KeptGraph {
  readonly edges: Dependency[];
  readonly declarations: Dependency[];
  readonly ids: Set<string>;
}

export class PolicyCheck {
  constructor(
    private readonly repository: Repository,
    private readonly rules: readonly PolicyRule[] | null,
  ) {}

  keptGraph(): KeptGraph {
    const ignores = new PolicyRules(this.rules).ignores();
    const dropped = (id: string) =>
      !Library.owns(id) && ignores.some((rule) => rule.ignores(id));

    const ids = new Set<string>();

    for (const file of this.repository.files) {
      if (!dropped(file.path)) {
        ids.add(file.path);
      }
    }

    const kept = this.repository.dependencies.filter(
      (edge) =>
        edge.inferred === undefined && !dropped(edge.from) && !dropped(edge.to),
    );
    const edges = kept.filter((edge) => edge.countsAsEdge);
    const declarations = kept.filter((edge) => !edge.countsAsEdge);

    for (const edge of edges) {
      ids.add(edge.from);

      if (!Library.owns(edge.to)) {
        ids.add(edge.to);
      }
    }

    return { edges, declarations, ids };
  }

  violations(): Violation[] {
    const forbids = new PolicyRules(this.rules).forbids();
    const { edges } = this.keptGraph();
    const found = new Map<
      string,
      {
        readonly file: string;
        readonly pattern: string;
        readonly dependencies: { to: string; kind: string; lines: number[] }[];
      }
    >();

    for (const edge of edges) {
      if (edge.from === edge.to) {
        continue;
      }

      for (const rule of forbids) {
        if (!rule.forbids(edge.from, edge.to)) {
          continue;
        }

        const key = `${edge.from}\u0000forbid ${rule.pattern}`;
        const group = found.get(key) ?? {
          file: edge.from,
          pattern: rule.pattern,
          dependencies: [],
        };

        found.set(key, group);

        const existing = group.dependencies.find(
          (one) => one.to === edge.to && one.kind === edge.kind,
        );

        if (existing) {
          existing.lines.push(edge.line);
        } else {
          group.dependencies.push({
            to: edge.to,
            kind: edge.kind,
            lines: [edge.line],
          });
        }
      }
    }

    return [...found.values()]
      .sort(
        (a, b) =>
          this.byCodeUnit(a.file, b.file) ||
          this.byCodeUnit(`forbid ${a.pattern}`, `forbid ${b.pattern}`),
      )
      .map(
        (group) =>
          new Violation({
            file: group.file,
            rule: { type: "forbid", pattern: group.pattern },
            dependencies: group.dependencies
              .map(
                (one): ViolationDependency => ({
                  to: one.to,
                  kind: one.kind,
                  lines: [...new Set(one.lines)].sort((a, b) => a - b),
                }),
              )
              .sort(
                (a, b) =>
                  this.byCodeUnit(a.to, b.to) ||
                  this.byCodeUnit(a.kind, b.kind),
              ),
          }),
      );
  }

  cycleWarnings(): Warning[] {
    const { edges, ids } = this.keptGraph();
    const internal = new Map<string, Set<string>>();

    for (const id of ids) {
      internal.set(id, new Set());
    }

    for (const edge of edges) {
      if (edge.from === edge.to || Library.owns(edge.to)) {
        continue;
      }

      internal.get(edge.from)?.add(edge.to);
    }

    const byCodeUnit = (a: string, b: string) => this.byCodeUnit(a, b);
    const sorted = [...ids].sort(byCodeUnit);
    const groups = sealedGroups(this.repository, edges);
    const groupOf = (id: string) => groups.get(id) ?? id;
    const crossing = new Map<string, Set<string>>();
    const groupSuccessors = new Map<string, Set<string>>();

    for (const id of sorted) {
      crossing.set(id, new Set());
      groupSuccessors.set(groupOf(id), new Set());
    }

    for (const id of sorted) {
      for (const to of internal.get(id) ?? []) {
        if (groupOf(to) !== groupOf(id)) {
          crossing.get(id)?.add(to);
          groupSuccessors.get(groupOf(id))?.add(groupOf(to));
        }
      }
    }

    const groupIds = [...groupSuccessors.keys()].sort(byCodeUnit);
    const successors = new Map<string, string[]>();

    for (const group of groupIds) {
      successors.set(
        group,
        [...(groupSuccessors.get(group) ?? [])].sort(byCodeUnit),
      );
    }

    return strongComponents(groupIds, successors)
      .filter((component) => component.length >= 2)
      .map((component): Warning => {
        const members = new Set(component);
        const inside = sorted.flatMap((from) =>
          members.has(groupOf(from))
            ? [...(crossing.get(from) ?? [])]
                .filter((to) => members.has(groupOf(to)))
                .sort(byCodeUnit)
                .map((to) => ({ from, to }))
            : [],
        );
        const files = [
          ...new Set(inside.flatMap((edge) => [edge.from, edge.to])),
        ].sort(byCodeUnit);

        return new Warning({
          kind: "cycle",
          id: `cycle:${files.join(",")}`,
          principle: "levelization",
          fixPattern: "break-cycle",
          summary: `cycle of ${files.length} files: ${files.join(", ")}`,
          files,
          dependencies: inside,
        });
      })
      .sort((a, b) => byCodeUnit(a.files[0] ?? "", b.files[0] ?? ""));
  }

  private byCodeUnit(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
