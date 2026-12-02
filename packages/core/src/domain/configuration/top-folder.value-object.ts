export class TopFolder {
  private constructor(private readonly file: string) {}

  static of(file: string): TopFolder {
    return new TopFolder(file);
  }

  name(): string {
    const at = this.file.indexOf("/");

    return at === -1 ? "." : this.file.slice(0, at);
  }
}
