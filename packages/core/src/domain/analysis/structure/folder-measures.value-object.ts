import { Library } from "../../dependency.js";
import type { Member } from "../../member.js";
import type { Repository } from "../../repository.js";
import { ModuleFolder } from "../module-folder.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";
import { AbstractMemberSpecification } from "./abstract-member.specification.js";

export interface FolderMetrics {
  readonly id: string;
  readonly modules: number;
  readonly afferent: number;
  readonly efferent: number;
  readonly instability: number | null;
  readonly exported_members: number;
  readonly abstract_members: number;
  readonly abstractness: number | null;
  readonly distance: number | null;
}

export class FolderMeasures {
  private readonly abstract = new AbstractMemberSpecification();

  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
  ) {}

  rows(): FolderMetrics[] {
    const members = new Map<string, readonly Member[]>();
    const kept = new PolicyCheck(this.repository, this.policy).keptGraph();

    for (const file of this.repository.files) {
      if (kept.ids.has(file.path) && !members.has(file.path)) {
        members.set(file.path, file.members);
      }
    }

    const byFolder = new Map<string, string[]>();

    for (const id of kept.ids) {
      const folder = ModuleFolder.of(id).id;

      byFolder.set(folder, [...(byFolder.get(folder) ?? []), id]);
    }

    const { incoming, outgoing } = this.crossings(kept.edges);

    return [...byFolder.keys()].sort(this.compare).map((folder) => {
      const held = byFolder.get(folder) as string[];
      const exported = held
        .flatMap((id) => members.get(id) ?? [])
        .filter((member) => member.exported);
      const abstractCount = exported.filter((member) =>
        this.abstract.isSatisfiedBy(member),
      ).length;
      const afferent = incoming.get(folder)?.size ?? 0;
      const efferent = outgoing.get(folder)?.size ?? 0;
      const rawI =
        afferent + efferent === 0 ? null : efferent / (afferent + efferent);
      const rawA =
        exported.length === 0 ? null : abstractCount / exported.length;

      return {
        id: folder,
        modules: held.length,
        afferent,
        efferent,
        instability: rawI === null ? null : this.round(rawI),
        exported_members: exported.length,
        abstract_members: abstractCount,
        abstractness: rawA === null ? null : this.round(rawA),
        distance:
          rawI === null || rawA === null
            ? null
            : this.round(Math.abs(rawA + rawI - 1)),
      };
    });
  }

  private crossings(kept: readonly { from: string; to: string }[]): {
    incoming: Map<string, Set<string>>;
    outgoing: Map<string, Set<string>>;
  } {
    const seen = new Set<string>();
    const incoming = new Map<string, Set<string>>();
    const outgoing = new Map<string, Set<string>>();
    const add = (map: Map<string, Set<string>>, folder: string, id: string) => {
      const held = map.get(folder) ?? new Set<string>();

      held.add(id);
      map.set(folder, held);
    };

    for (const edge of kept) {
      const key = `${edge.from}\0${edge.to}`;

      if (edge.from === edge.to || seen.has(key)) {
        continue;
      }

      seen.add(key);

      const source = ModuleFolder.of(edge.from).id;

      if (Library.owns(edge.to)) {
        continue;
      }

      const target = ModuleFolder.of(edge.to).id;

      if (source === target) {
        continue;
      }

      add(outgoing, source, edge.from);
      add(incoming, target, edge.from);
    }

    return { incoming, outgoing };
  }

  private compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  private round(value: number): number {
    return Math.round(value * 10000) / 10000;
  }
}
