import type {
  SetupDirectoryEntry,
  SetupFiles,
  SetupPath,
} from "../../src/index.js";

function parentOf(path: string): string {
  const at = path.lastIndexOf("/");

  return at <= 0 ? "/" : path.slice(0, at);
}

export class FakeSetupFiles implements SetupFiles {
  private static pathOf(file: SetupPath | string): string {
    return typeof file === "string" ? file : file.value;
  }

  readonly files = new Map<string, string>();
  readonly directories = new Set<string>();

  seed(path: string, text: string): void {
    this.files.set(path, text);
  }

  directory(path: string): void {
    this.directories.add(path);
  }

  text(file: SetupPath | string): string | null {
    return this.files.get(FakeSetupFiles.pathOf(file)) ?? null;
  }

  exists(file: SetupPath | string): boolean {
    const path = FakeSetupFiles.pathOf(file);

    return this.files.has(path) || this.isDirectory(path);
  }

  children(at: SetupPath | string): SetupDirectoryEntry[] | null {
    const directory = FakeSetupFiles.pathOf(at);

    if (!this.isDirectory(directory)) {
      return null;
    }

    const prefix = directory.endsWith("/") ? directory : `${directory}/`;
    const found = new Map<string, SetupDirectoryEntry["kind"]>();

    for (const path of this.files.keys()) {
      if (path.startsWith(prefix)) {
        const [name, ...rest] = path.slice(prefix.length).split("/");

        found.set(name as string, rest.length === 0 ? "file" : "directory");
      }
    }

    for (const path of this.directories) {
      if (path.startsWith(prefix) && path !== directory) {
        const [name] = path.slice(prefix.length).split("/");

        found.set(name as string, "directory");
      }
    }

    return [...found].map(([name, kind]) => ({ name, kind }));
  }

  write(file: SetupPath | string, text: string): void {
    const path = FakeSetupFiles.pathOf(file);

    this.files.set(path, text);
    this.directories.add(parentOf(path));
  }

  remove(file: SetupPath | string): void {
    this.files.delete(FakeSetupFiles.pathOf(file));
  }

  snapshot(): string {
    return JSON.stringify([...this.files].sort());
  }

  private isDirectory(path: string): boolean {
    const prefix = path.endsWith("/") ? path : `${path}/`;

    return (
      this.directories.has(path) ||
      [...this.files.keys()].some((file) => file.startsWith(prefix)) ||
      [...this.directories].some((one) => one.startsWith(prefix))
    );
  }
}
