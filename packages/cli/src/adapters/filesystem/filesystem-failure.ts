export class FilesystemFailure {
  private static readonly ABSENT = new Set(["ENOENT", "ENOTDIR"]);

  private constructor(private readonly code: unknown) {}

  static of(error: unknown): FilesystemFailure {
    return new FilesystemFailure(
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined,
    );
  }

  isAbsentPath(): boolean {
    return (
      typeof this.code === "string" && FilesystemFailure.ABSENT.has(this.code)
    );
  }

  isAbsentFile(): boolean {
    return this.isAbsentPath() || this.code === "EISDIR";
  }
}
