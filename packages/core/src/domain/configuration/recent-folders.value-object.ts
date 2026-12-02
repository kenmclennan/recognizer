export class RecentFolders {
  static readonly LIMIT = 10;

  private constructor(readonly folders: readonly string[]) {}

  static of(folders: readonly string[]): RecentFolders {
    return new RecentFolders(
      [...new Set(folders)].slice(0, RecentFolders.LIMIT),
    );
  }

  static loaded(value: unknown): RecentFolders {
    return Array.isArray(value) &&
      value.every((entry) => typeof entry === "string")
      ? RecentFolders.of(value)
      : RecentFolders.of([]);
  }

  recorded(folder: string): RecentFolders {
    return RecentFolders.of([
      folder,
      ...this.folders.filter((entry) => entry !== folder),
    ]);
  }

  forgotten(folder: string): RecentFolders {
    return RecentFolders.of(this.folders.filter((entry) => entry !== folder));
  }

  list(): string[] {
    return [...this.folders];
  }
}
