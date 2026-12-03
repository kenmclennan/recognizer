import { Folder } from "../folder.js";
import type { Principle } from "../principles.js";
import type { Finding } from "./finding.entity.js";
import {
  type FindingsLevel,
  FindingsTally,
} from "./finding-order.value-object.js";
import { type FindingNote, FindingNotes } from "./finding-text.value-object.js";

export type HealthDisc = "red" | "amber" | "grey" | "green";

export type ModuleStanding = {
  readonly disc: HealthDisc;
  readonly findings: readonly FindingNote[];
};

export type SelectionStanding = {
  readonly count: number;
  readonly violations: number;
  readonly level: FindingsLevel;
};

export type SelectionStandings = {
  readonly repository: SelectionStanding;
  readonly byPath: Readonly<Record<string, SelectionStanding>>;
};

export class ModuleStandings {
  constructor(
    private readonly input: {
      readonly modules: readonly string[];
      readonly documents: readonly { readonly findings: readonly Finding[] }[];
      readonly measured: ReadonlySet<string>;
      readonly published: readonly Principle[];
    },
  ) {}

  byModule(): Record<string, ModuleStanding> {
    const byModule = new FindingNotes(
      this.input.documents,
      this.input.published,
    ).byModule();
    const standings: Record<string, ModuleStanding> = {};

    for (const id of new Set(this.input.modules)) {
      const findings = byModule.get(id) ?? [];
      const disc: HealthDisc =
        new FindingsTally(findings).standing().level === "violation"
          ? "red"
          : findings.length > 0
            ? "amber"
            : this.input.measured.has(id)
              ? "green"
              : "grey";

      if (disc !== "grey" || findings.length > 0) {
        standings[id] = { disc, findings };
      }
    }

    return standings;
  }
}

export class HealthDiscs {
  private static readonly RANK: Record<HealthDisc, number> = {
    green: 0,
    grey: 1,
    amber: 2,
    red: 3,
  };

  constructor(private readonly discs: readonly HealthDisc[]) {}

  worst(): HealthDisc {
    let worst: HealthDisc = "green";

    for (const disc of this.discs) {
      if (HealthDiscs.RANK[disc] > HealthDiscs.RANK[worst]) {
        worst = disc;
      }
    }

    return worst;
  }
}

export class FolderStandings {
  constructor(
    private readonly input: {
      readonly modules: readonly string[];
      readonly standings: Readonly<Record<string, ModuleStanding>>;
    },
  ) {}

  byFolder(): Record<string, HealthDisc> {
    const under = new Map<string, HealthDisc[]>();

    for (const id of new Set(this.input.modules)) {
      const disc = this.input.standings[id]?.disc ?? "grey";

      for (const folder of Folder.chainOf(id)) {
        const discs = under.get(folder.path) ?? [];

        discs.push(disc);
        under.set(folder.path, discs);
      }
    }

    const folders: Record<string, HealthDisc> = {};

    for (const [path, discs] of under) {
      folders[path] = new HealthDiscs(discs).worst();
    }

    return folders;
  }
}

export class SelectionTally {
  constructor(
    private readonly input: {
      readonly modules: readonly string[];
      readonly standings: Readonly<Record<string, ModuleStanding>>;
      readonly visible: readonly (readonly Finding[])[];
    } = { modules: [], standings: {}, visible: [] },
  ) {}

  standings(): SelectionStandings {
    const notesByPath = new Map<string, FindingNote[]>();

    for (const id of new Set(this.input.modules)) {
      const notes = this.input.standings[id]?.findings ?? [];

      if (notes.length === 0) {
        continue;
      }

      notesByPath.set(id, [...notes]);

      for (const folder of Folder.chainOf(id)) {
        const held = notesByPath.get(folder.path) ?? [];

        held.push(...notes);
        notesByPath.set(folder.path, held);
      }
    }

    const byPath: Record<string, SelectionStanding> = {};

    for (const [path, notes] of notesByPath) {
      byPath[path] = {
        count: notes.length,
        ...new FindingsTally(notes).standing(),
      };
    }

    const records = this.input.visible.flat();

    return {
      repository: {
        count: records.length,
        ...new FindingsTally(records).standing(),
      },
      byPath,
    };
  }
}
