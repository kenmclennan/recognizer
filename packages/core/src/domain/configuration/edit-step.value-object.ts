import { KeyLookup } from "./key-lookup.value-object.js";
import type { PublishedKeys, Segment } from "./published-keys.value-object.js";

export type Step =
  | { kind: "key"; name: string }
  | { kind: "entry"; identity: string; name: string };

export class EditSteps {
  private constructor(
    private readonly steps: readonly Step[],
    private readonly published: PublishedKeys,
  ) {}

  static from(steps: readonly Step[], published: PublishedKeys): EditSteps {
    return new EditSteps(steps, published);
  }

  list(): Step[] {
    return [...this.steps];
  }

  count(): number {
    return this.steps.length;
  }

  holdsSettingsAt(at: number): boolean {
    const names = this.steps.slice(0, at).map((entry) => entry.name);

    if (names.length === 0) {
      return false;
    }

    const found = KeyLookup.of(this.published).findKey(names);

    return (
      "found" in found &&
      found.found.type === "boolean" &&
      this.published.keys.some(
        (key) =>
          key.segments.length > names.length &&
          names.every((name, index) =>
            this.matches(key.segments[index] as Segment, name),
          ),
      )
    );
  }

  dropsEmptyHolder(): boolean {
    return (
      this.holdsSettingsAt(this.steps.length - 1) ||
      this.steps[0]?.name === "describer"
    );
  }

  private matches(segment: Segment, name: string): boolean {
    return "literal" in segment
      ? segment.literal === name
      : segment.pattern.test(name);
  }
}
