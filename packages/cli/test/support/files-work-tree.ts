import type { FileStamp, RepositoryRoot, WorkTree } from "@recognizer/core";
import type { FakeFiles } from "./io/files.js";

export class FilesWorkTree implements WorkTree {
  constructor(private readonly files: FakeFiles) {}

  private path(root: string, relative: string): string {
    return relative === "" ? root : `${root}/${relative}`;
  }

  async isFile(root: RepositoryRoot, relative: string): Promise<boolean> {
    return this.files
      .list(root.value)
      .includes(this.path(root.value, relative));
  }

  async stamp(
    root: RepositoryRoot,
    relative: string,
  ): Promise<FileStamp | null> {
    const path = this.path(root.value, relative);

    return this.files.list(root.value).includes(path)
      ? {
          modified: this.files.modified(path),
          length: this.files.readBytes(path).length,
        }
      : null;
  }

  async hash(root: RepositoryRoot, relative: string): Promise<string | null> {
    return this.files.hashFile(this.path(root.value, relative));
  }

  async exists(root: RepositoryRoot, relative: string): Promise<boolean> {
    return this.files.exists(this.path(root.value, relative));
  }

  async walk(
    root: RepositoryRoot,
    relative: string,
    descend: (path: string) => Promise<boolean>,
  ): Promise<readonly string[]> {
    const folder = this.path(root.value, relative);

    if (!this.files.exists(folder)) {
      return [];
    }

    const found: string[] = [];

    for (const entry of this.files.readDir(folder)) {
      const path = relative === "" ? entry.name : `${relative}/${entry.name}`;

      if (entry.kind === "directory") {
        if (await descend(path)) {
          found.push(...(await this.walk(root, path, descend)));
        }
      } else {
        found.push(path);
      }
    }

    return found;
  }
}
