export interface StructureRowChange {
  readonly path: string;
  readonly kind: "modified" | "added" | "deleted";
}

export interface StructureRowChanges {
  readonly files: readonly StructureRowChange[];
  readonly moved: {
    readonly branch: string | null;
    readonly commit: string;
  } | null;
}

export type StructureRowState =
  | { kind: "never-run" }
  | { kind: "current"; at: number; moved?: StructureRowChanges["moved"] }
  | { kind: "out-of-date"; at: number; changes: StructureRowChanges };

export const NO_STRUCTURE_CHANGES: StructureRowChanges = {
  files: [],
  moved: null,
};

export class StructureRowStates {
  private constructor(
    private readonly scan: { at: number; changes: StructureRowChanges } | null,
  ) {}

  static of(
    scan: { at: number; changes: StructureRowChanges } | null,
  ): StructureRowStates {
    return new StructureRowStates(scan);
  }

  state(): StructureRowState {
    const { scan } = this;
    if (scan === null) {
      return { kind: "never-run" };
    }

    if (scan.changes.files.length === 0) {
      return scan.changes.moved === null
        ? { kind: "current", at: scan.at }
        : { kind: "current", at: scan.at, moved: scan.changes.moved };
    }

    return { kind: "out-of-date", at: scan.at, changes: scan.changes };
  }
}
