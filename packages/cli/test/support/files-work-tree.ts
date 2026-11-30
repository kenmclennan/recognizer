import type { FileStamp, WorkTree } from "@recognizer/core";
import type { FakeFiles } from "./io/files.js";

export class FilesWorkTree implements WorkTree {
  constructor(private readonly files: FakeFiles) {}

  private path(root: string, relative: string): string {
    return relative === "" ? root : `${root}/${relative}`;
  }

  async isFile(root: string, relative: string): Promise<boolean> {
    return this.files.list(root).includes(this.path(root, relative));
  }

  async stamp(root: string, relative: string): Promise<FileStamp | null> {
    const path = this.path(root, relative);

    return this.files.list(root).includes(path)
      ? {
          modified: this.files.modified(path),
          length: this.files.readBytes(path).length,
        }
      : null;
  }

  async hash(root: string, relative: string): Promise<string | null> {
    return this.files.hashFile(this.path(root, relative));
  }

  async exists(root: string, relative: string): Promise<boolean> {
    return this.files.exists(this.path(root, relative));
  }

  async walk(
    root: string,
    relative: string,
    descend: (path: string) => Promise<boolean>,
  ): Promise<readonly string[]> {
    const folder = this.path(root, relative);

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
