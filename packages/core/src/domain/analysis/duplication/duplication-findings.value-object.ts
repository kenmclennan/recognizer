import type { DuplicationSettings } from "../../duplication-settings.js";
import { Warning } from "../warning.entity.js";
import { CodePointText } from "./code-point-text.value-object.js";
import {
  DuplicationFamily,
  FIX_PATTERN,
  PRINCIPLE,
} from "./duplication-family.value-object.js";
import type { DuplicationUnit } from "./duplication-unit.value-object.js";
import { FingerprintSets, type Pair } from "./fingerprint-sets.value-object.js";
import { Similarity } from "./similarity.value-object.js";
import { type ScoredEdge, UnitFamilies } from "./unit-families.value-object.js";

export const MODULE_MIN_FUNCTIONS = 2;
export const MODULE_MATCH_SHARE = 0.75;

interface ModulePair {
  readonly modules: readonly [string, string];
  readonly edges: ScoredEdge[];
}

interface ModuleGrouping {
  readonly findings: Warning[];
  readonly absorbed: Set<ScoredEdge>;
}

export class DuplicationFindings {
  constructor(
    readonly units: readonly DuplicationUnit[],
    readonly settings: DuplicationSettings,
  ) {}

  all(): Warning[] {
    const units = this.units;
    const settings = this.settings;
    const edges = new FingerprintSets(units.map((unit) => unit.fingerprints))
      .prunedPairs(settings.threshold)
      .filter(
        ([i, j]: Pair) =>
          !(units[i] as DuplicationUnit).nests(units[j] as DuplicationUnit),
      )
      .map(
        ([i, j, intersection, union]: Pair) =>
          [i, j, intersection / union] as const,
      );
    const pairFloor = Math.max(settings.min_lines, settings.pair_min_lines);
    const grouped = this.moduleFindings(edges);
    const findings: Warning[] = [...grouped.findings];
    const rest = edges.filter((edge) => !grouped.absorbed.has(edge));

    for (const [indices, score] of new UnitFamilies(rest).all()) {
      const members = indices.map((index) => units[index] as DuplicationUnit);

      if (
        members.length === 2 &&
        Math.min(...members.map((u) => u.floorLines)) < pairFloor
      ) {
        continue;
      }

      findings.push(new DuplicationFamily(members, score).warning());
    }

    return findings;
  }

  private moduleFinding(
    modules: readonly string[],
    edges: readonly ScoredEdge[],
  ): Warning {
    const units = this.units;
    const sorted = [...modules].sort((a, b) =>
      new CodePointText(a).compareTo(b),
    );
    const touched = new Map<number, DuplicationUnit>();
    const pairs: string[] = [];
    let lowest = 1;

    for (const [i, j, score] of edges) {
      const a = units[i] as DuplicationUnit;
      const b = units[j] as DuplicationUnit;

      touched.set(i, a);
      touched.set(j, b);
      lowest = Math.min(lowest, score);

      const [first, second] = [a, b].sort((x, y) =>
        new CodePointText(x.module).compareTo(y.module),
      ) as [DuplicationUnit, DuplicationUnit];

      pairs.push(
        `${first.qualified} in ${first.module} ~ ${second.qualified} in ${second.module}`,
      );
    }

    const members = [...touched.values()].sort((a, b) =>
      new CodePointText(a.identity).compareTo(b.identity),
    );
    const suffix = sorted.length === 2 ? "" : `#${sorted.length}`;

    return new Warning({
      id: `duplication:modules:${sorted[0]}|${sorted[1]}${suffix}`,
      kind: "duplication",
      principle: PRINCIPLE,
      fixPattern: FIX_PATTERN,
      summary: `${sorted.join(", ")} copy each other: ${pairs.sort((a, b) => new CodePointText(a).compareTo(b)).join("; ")}`,
      files: sorted,
      members: members.map((unit) => unit.member()),
      measures: { similarity: new Similarity(lowest).rounded() },
    });
  }

  private moduleFindings(edges: readonly ScoredEdge[]): ModuleGrouping {
    const units = this.units;
    const floor = Math.max(
      this.settings.min_lines,
      this.settings.pair_min_lines,
    );
    const eligible = new Map<string, number>();

    for (const unit of units) {
      eligible.set(unit.module, (eligible.get(unit.module) ?? 0) + 1);
    }

    const byPair = new Map<string, ModulePair>();

    for (const edge of edges) {
      const a = units[edge[0]] as DuplicationUnit;
      const b = units[edge[1]] as DuplicationUnit;

      if (
        a.module === b.module ||
        Math.min(a.floorLines, b.floorLines) < floor
      ) {
        continue;
      }

      const modules = [a.module, b.module].sort((x, y) =>
        new CodePointText(x).compareTo(y),
      ) as [string, string];
      const key = JSON.stringify(modules);
      const pair = byPair.get(key) ?? { modules, edges: [] };

      pair.edges.push(edge);
      byPair.set(key, pair);
    }

    const parent = new Map<string, string>();

    const find = (start: string): string => {
      let node = start;

      while ((parent.get(node) ?? node) !== node) {
        node = parent.get(node) as string;
      }

      parent.set(start, node);

      return node;
    };

    const qualifying: [string, string][] = [];

    for (const { modules, edges: list } of byPair.values()) {
      const [x, y] = modules;
      const sideOf = (module: string) => {
        const touched = new Set<number>();

        for (const [i, j] of list) {
          for (const index of [i, j]) {
            if ((units[index] as DuplicationUnit).module === module) {
              touched.add(index);
            }
          }
        }

        return touched.size;
      };
      const left = sideOf(x);
      const right = sideOf(y);

      if (
        left >= MODULE_MIN_FUNCTIONS &&
        right >= MODULE_MIN_FUNCTIONS &&
        left >= MODULE_MATCH_SHARE * (eligible.get(x) as number) &&
        right >= MODULE_MATCH_SHARE * (eligible.get(y) as number)
      ) {
        qualifying.push([x, y]);
        parent.set(find(x), find(y));
      }
    }

    const components = new Map<string, Set<string>>();

    for (const [x, y] of qualifying) {
      const root = find(x);
      const set = components.get(root) ?? new Set<string>();

      set.add(x);
      set.add(y);
      components.set(root, set);
    }

    const absorbed = new Set<ScoredEdge>();
    const grouped = new Map<string, ScoredEdge[]>();

    for (const edge of edges) {
      const a = (units[edge[0]] as DuplicationUnit).module;
      const b = (units[edge[1]] as DuplicationUnit).module;

      if (a === b || !components.has(find(a)) || find(a) !== find(b)) {
        continue;
      }

      absorbed.add(edge);

      const list = grouped.get(find(a)) ?? [];

      list.push(edge);
      grouped.set(find(a), list);
    }

    const findings = [...components].map(([root, modules]) =>
      this.moduleFinding([...modules], grouped.get(root) as ScoredEdge[]),
    );

    return { findings, absorbed };
  }
}
