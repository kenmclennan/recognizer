export interface SetupDirectoryEntry {
  readonly name: string;
  readonly kind: "file" | "directory" | "other";
}

export interface SetupFiles {
  text(path: string): string | null;
  exists(path: string): boolean;
  children(directory: string): SetupDirectoryEntry[] | null;
  write(path: string, text: string): void;
  remove(path: string): void;
}
