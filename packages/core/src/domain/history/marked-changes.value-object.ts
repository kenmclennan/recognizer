import type { ExtractionSelection } from "../extraction.js";
import type { Repository } from "../repository.js";
import { ScanSelection } from "./scan-selection.value-object.js";

export type Mark = "added" | "modified" | "removed" | "renamed";

export type FileChange = {
  readonly status: "A" | "M" | "D" | "T" | "R";
  readonly path: string;
  readonly from?: string;
};

export type MarkedFile = {
  readonly id: string;
  readonly mark: Mark;
  readonly box: "current" | "base" | "none";
  readonly from?: string;
};

export type ChangeStatus = Mark | "elsewhere";

export class MarkedChanges {
  private constructor(
    readonly files: MarkedFile[],
    readonly unmatched: number,
  ) {}

  static statusOf(
    change: FileChange,
    selections: readonly ExtractionSelection[],
  ): ChangeStatus {
    if (
      selections.length > 0 &&
      !selections.some((selection) =>
        new ScanSelection(selection).accepts(change.path),
      )
    ) {
      return "elsewhere";
    }

    switch (change.status) {
      case "A":
        return "added";
      case "D":
        return "removed";
      case "R":
        return "renamed";
      default:
        return "modified";
    }
  }

  static of(
    changes: readonly FileChange[],
    head: Repository,
    base: Repository | null,
  ): MarkedChanges {
    const now = MarkedChanges.modulesOf(head);
    const before = base === null ? null : MarkedChanges.modulesOf(base);
    const selections = [
      ...MarkedChanges.selectionsOf(head),
      ...(base === null ? [] : MarkedChanges.selectionsOf(base)),
    ];
    const marked = new Map<string, MarkedFile>();
    let unmatched = 0;

    for (const change of changes) {
      const status = MarkedChanges.statusOf(change, selections);

      if (status === "elsewhere") {
        continue;
      }

      if (status === "removed") {
        if (before === null || before.has(change.path)) {
          marked.set(change.path, {
            id: change.path,
            mark: "removed",
            box: before === null ? "none" : "base",
          });
        } else {
          unmatched += 1;
        }

        continue;
      }

      if (!now.has(change.path)) {
        unmatched += 1;

        continue;
      }

      marked.set(change.path, {
        id: change.path,
        mark: status,
        box: "current",
        ...(status === "renamed" && change.from !== undefined
          ? { from: change.from }
          : {}),
      });
    }

    return new MarkedChanges(
      [...marked.values()].sort((a, b) => a.id.localeCompare(b.id)),
      unmatched,
    );
  }

  private static selectionsOf(repository: Repository): ExtractionSelection[] {
    return repository.extractions.map(({ selection }) => selection);
  }

  private static modulesOf(repository: Repository): Set<string> {
    return new Set(repository.files.map((file) => file.path));
  }
}

export class ChangeClassification {
  readonly added: string[] = [];
  readonly modified: string[] = [];
  readonly renamed: string[] = [];
  readonly removed: string[] = [];
  readonly elsewhere: string[] = [];

  private constructor() {}

  static ofChanges(
    changes: readonly FileChange[],
    selections: readonly ExtractionSelection[],
  ): ChangeClassification {
    const result = new ChangeClassification();

    for (const change of changes) {
      result[MarkedChanges.statusOf(change, selections)].push(change.path);
    }

    return result;
  }

  static ofOpened(
    changes: readonly FileChange[],
    marked: readonly MarkedFile[],
  ): ChangeClassification {
    const result = new ChangeClassification();
    const byId = new Map(marked.map((entry) => [entry.id, entry]));

    for (const change of changes) {
      const entry = byId.get(change.path);

      if (entry !== undefined && entry.box !== "none") {
        result[entry.mark].push(change.path);
      } else {
        result.elsewhere.push(change.path);
      }
    }

    return result;
  }
}
