export class ViewName {
  static readonly MAX_LENGTH = 64;

  private static readonly PATTERN = new RegExp(
    `^[A-Za-z0-9][A-Za-z0-9_-]{0,${ViewName.MAX_LENGTH - 1}}$`,
  );

  static isValid(text: string): boolean {
    return ViewName.PATTERN.test(text);
  }

  static parse(text: string): ViewName | null {
    return ViewName.isValid(text) ? new ViewName(text) : null;
  }

  static fromTitle(title: string): string {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    if (slug.length <= ViewName.MAX_LENGTH) {
      return slug;
    }

    const kept =
      slug[ViewName.MAX_LENGTH] === "-"
        ? slug.slice(0, ViewName.MAX_LENGTH)
        : ViewName.cutBack(slug.slice(0, ViewName.MAX_LENGTH));

    return kept.replace(/-+$/, "");
  }

  private static cutBack(head: string): string {
    const dash = head.lastIndexOf("-");

    return dash > 0 ? head.slice(0, dash) : head;
  }

  private constructor(readonly value: string) {}

  toString(): string {
    return this.value;
  }
}
