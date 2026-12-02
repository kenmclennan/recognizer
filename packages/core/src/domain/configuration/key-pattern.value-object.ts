import type { Segment } from "./published-keys.value-object.js";

export type SegmentMatch =
  | { matched: true }
  | { matched: false; miss: string | null };

export class KeyPattern {
  private constructor(private readonly segments: readonly Segment[]) {}

  static of(segments: readonly Segment[]): KeyPattern {
    return new KeyPattern(segments);
  }

  static compile(
    owner: string,
    placeholders: Record<string, string>,
    key: string,
  ): KeyPattern {
    return new KeyPattern(
      key.split(".").map((part): Segment => {
        const match = /^<([a-z][a-z0-9_]*)>$/.exec(part);

        if (match === null) {
          return { literal: part };
        }

        const name = match[1] as string;
        const pattern = placeholders[name];

        if (pattern === undefined) {
          throw new Error(
            `${owner}: key ${key} uses the placeholder <${name}> that it does not define`,
          );
        }

        return { placeholder: name, pattern: new RegExp(pattern) };
      }),
    );
  }

  parts(): Segment[] {
    return [...this.segments];
  }

  literals(): number {
    return this.segments.filter((segment) => "literal" in segment).length;
  }

  collidesWith(other: KeyPattern): boolean {
    return (
      this.segments.length === other.segments.length &&
      this.literals() === other.literals() &&
      this.segments.every((segment, at) =>
        this.overlaps(segment, other.segments[at] as Segment),
      )
    );
  }

  match(typed: string[]): SegmentMatch {
    if (this.segments.length !== typed.length) {
      return { matched: false, miss: null };
    }

    let miss: string | null = null;

    for (const [at, segment] of this.segments.entries()) {
      const part = typed[at] as string;

      if ("literal" in segment) {
        if (segment.literal !== part) {
          return { matched: false, miss: null };
        }
      } else if (!segment.pattern.test(part)) {
        miss ??= `${part} is not a valid <${segment.placeholder}>: it must match ${segment.pattern.source}`;
      }
    }

    return miss === null ? { matched: true } : { matched: false, miss };
  }

  private overlaps(a: Segment, b: Segment): boolean {
    if ("literal" in a && "literal" in b) {
      return a.literal === b.literal;
    }

    if ("literal" in a && "placeholder" in b) {
      return b.pattern.test(a.literal) && !a.literal.includes(".");
    }

    if ("placeholder" in a && "literal" in b) {
      return a.pattern.test(b.literal) && !b.literal.includes(".");
    }

    return true;
  }
}
