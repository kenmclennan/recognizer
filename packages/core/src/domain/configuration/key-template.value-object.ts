export class KeyTemplate {
  private constructor(private readonly text: string) {}

  static of(text: string): KeyTemplate {
    return new KeyTemplate(text);
  }

  covers(set: string): boolean {
    const wanted = this.text.split(".");
    const given = set.split(".");

    return (
      wanted.length === given.length &&
      wanted.every(
        (part, at) => /^<[a-z][a-z0-9_]*>$/.test(part) || part === given[at],
      )
    );
  }
}
