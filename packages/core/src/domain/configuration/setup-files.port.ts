import type { SetupPath } from "./setup-path.value-object.js";

export interface SetupDirectoryEntry {
  readonly name: string;
  readonly kind: "file" | "directory" | "other";
}

export interface SetupFiles {
  text(file: SetupPath): string | null;
  exists(file: SetupPath): boolean;
  children(directory: SetupPath): SetupDirectoryEntry[] | null;
  write(file: SetupPath, text: string): void;
  remove(file: SetupPath): void;
}
