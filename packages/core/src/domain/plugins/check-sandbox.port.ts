export interface SandboxEntry {
  readonly name: string;
  readonly kind: "file" | "directory" | "other";
}

export interface CheckSandbox {
  makeTempDir(): string;
  readFile(file: string): string;
  writeFile(file: string, content: string, mode?: number): void;
  exists(file: string): boolean;
  readDir(directory: string): SandboxEntry[];
  removeDir(directory: string): void;
}
