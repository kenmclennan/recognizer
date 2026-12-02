import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type { SetupFiles } from "../../../domain/configuration/setup-files.port.js";
import { baseName, joinPath } from "../../../domain/path.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type Snapshot = Map<string, string | null>;

export class SetupSnapshotService {
  constructor(
    private readonly files: SetupFiles,
    private readonly root: string,
  ) {}

  private filesUnder(directory: string, into: string[]): void {
    const entries = this.files.children(directory);

    if (entries === null) {
      return;
    }

    for (const entry of [...entries].sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      const path = joinPath(directory, entry.name);

      if (entry.kind === "directory") {
        if (
          !(
            baseName(directory) === RepositoryRoot.FOLDER &&
            entry.name === "cache"
          )
        ) {
          this.filesUnder(path, into);
        }
      } else if (entry.kind === "file") {
        into.push(path);
      }
    }
  }

  private recognizerFiles(): string[] {
    const found: string[] = [];

    this.filesUnder(joinPath(this.root, RepositoryRoot.FOLDER), found);

    return found;
  }

  snapshotOf(changes: PlannedChange[]): Snapshot {
    const snapshot: Snapshot = new Map();
    const restored = changes.flatMap((change) => change.restores ?? []);

    for (const path of [...this.recognizerFiles(), ...restored]) {
      snapshot.set(
        path,
        this.files.exists(path) ? this.files.text(path) : null,
      );
    }

    return snapshot;
  }

  restore(snapshot: Snapshot): void {
    for (const path of this.recognizerFiles()) {
      if (!snapshot.has(path)) {
        this.files.remove(path);
      }
    }

    for (const [path, content] of snapshot) {
      if (content === null) {
        if (this.files.exists(path)) {
          this.files.remove(path);
        }
      } else {
        this.files.write(path, content);
      }
    }
  }
}
