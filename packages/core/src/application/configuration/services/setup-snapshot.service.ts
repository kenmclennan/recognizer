import type { PlannedChange } from "../../../domain/configuration/setup-changes.value-object.js";
import type { SetupFiles } from "../../../domain/configuration/setup-files.port.js";
import { SetupPath } from "../../../domain/configuration/setup-path.value-object.js";
import { baseName, joinPath } from "../../../domain/path.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type Snapshot = Map<string, string | null>;

export class SetupSnapshotService {
  constructor(
    private readonly files: SetupFiles,
    private readonly root: RepositoryRoot,
  ) {}

  private filesUnder(directory: string, into: string[]): void {
    const entries = this.files.children(SetupPath.of(directory));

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

    this.filesUnder(joinPath(this.root.value, RepositoryRoot.FOLDER), found);

    return found;
  }

  snapshotOf(changes: PlannedChange[]): Snapshot {
    const snapshot: Snapshot = new Map();
    const restored = changes.flatMap((change) => change.restores ?? []);

    for (const path of [...this.recognizerFiles(), ...restored]) {
      const file = SetupPath.of(path);

      snapshot.set(
        path,
        this.files.exists(file) ? this.files.text(file) : null,
      );
    }

    return snapshot;
  }

  restore(snapshot: Snapshot): void {
    for (const path of this.recognizerFiles()) {
      if (!snapshot.has(path)) {
        this.files.remove(SetupPath.of(path));
      }
    }

    for (const [path, content] of snapshot) {
      const file = SetupPath.of(path);

      if (content === null) {
        if (this.files.exists(file)) {
          this.files.remove(file);
        }
      } else {
        this.files.write(file, content);
      }
    }
  }
}
