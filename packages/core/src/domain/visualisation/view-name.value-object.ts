import { InvalidRequest } from "../invalid-request.js";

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

  static of(text: string | undefined): ViewName {
    const parsed = ViewName.parse(text ?? "");

    if (parsed === null) {
      throw new InvalidRequest([
        `invalid view name: ${text ?? ""} (letters, digits, - and _, starting with a letter or digit, at most ${ViewName.MAX_LENGTH})`,
      ]);
    }

    return parsed;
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

  private static cutBack(slug: string): string {
    const dash = slug.lastIndexOf("-");

    return dash > 0 ? slug.slice(0, dash) : slug;
  }

  private constructor(readonly value: string) {}

  equals(other: ViewName): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
