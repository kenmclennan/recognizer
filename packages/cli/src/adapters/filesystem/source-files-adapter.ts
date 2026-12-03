import { join } from "node:path";
import type { RepositoryRoot, SourceFiles } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { FilesystemFailure } from "./filesystem-failure.js";

export class SourceFilesAdapter implements SourceFiles {
  constructor(private readonly io: Io) {}

  readBytes(root: RepositoryRoot, path: string): Uint8Array {
    return this.io.readBytes(join(root.value, path));
  }

  hashOf(root: RepositoryRoot, path: string): string | null {
    return this.io.hashFile(join(root.value, path));
  }

  readText(root: RepositoryRoot, path: string): string | null {
    try {
      return Buffer.from(this.io.readBytes(join(root.value, path))).toString(
        "utf8",
      );
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }
  }
}
