import type {
  SetupDirectoryEntry,
  SetupFiles,
  SetupPath,
} from "@recognizer/core";
import type { Io } from "../../cli.js";

export class SetupFilesAdapter implements SetupFiles {
  constructor(private readonly io: Io) {}

  text(file: SetupPath): string | null {
    try {
      return this.io.readBytes(file.value).toString("utf8");
    } catch {
      return null;
    }
  }

  exists(file: SetupPath): boolean {
    return this.io.exists(file.value);
  }

  children(directory: SetupPath): SetupDirectoryEntry[] | null {
    try {
      return this.io.readDir(directory.value);
    } catch {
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
