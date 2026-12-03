import type {
  SetupDirectoryEntry,
  SetupFiles,
  SetupPath,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { FilesystemFailure } from "./filesystem-failure.js";

export class SetupFilesAdapter implements SetupFiles {
  constructor(private readonly io: Io) {}

  text(file: SetupPath): string | null {
    try {
      return this.io.readBytes(file.value).toString("utf8");
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }
  }

  exists(file: SetupPath): boolean {
    return this.io.exists(file.value);
  }

  children(directory: SetupPath): SetupDirectoryEntry[] | null {
    try {
      return this.io.readDir(directory.value);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return null;
    }
  }

  write(file: SetupPath, text: string): void {
    this.io.writeFile(file.value, text);
  }

  remove(file: SetupPath): void {
    this.io.remove(file.value);
  }
}
