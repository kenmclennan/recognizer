export class RepositoryRoot {
  static readonly FOLDER = ".recognizer";

  private constructor(readonly value: string) {}

  static of(text: string): RepositoryRoot {
    return new RepositoryRoot(text);
  }

  equals(other: RepositoryRoot): boolean {
    return this.value === other.value;
  }

  relative(file: string): string {
    const prefix = this.value.endsWith("/") ? this.value : `${this.value}/`;

    return file.startsWith(prefix) ? file.slice(prefix.length) : file;
  }

  toString(): string {
    return this.value;
  }
}
