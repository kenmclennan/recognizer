import { InvalidRequest } from "../invalid-request.js";
import { KeyPattern } from "./key-pattern.value-object.js";
import type {
  Lookup,
  PublishedKey,
  PublishedKeys,
  PublishedSection,
  Segment,
} from "./published-keys.value-object.js";

export class KeyLookup {
  private constructor(private readonly published: PublishedKeys) {}

  static of(published: PublishedKeys): KeyLookup {
    return new KeyLookup(published);
  }

  findKey(typed: string[]): Lookup<PublishedKey> {
    return this.best(this.published.keys, typed);
  }

  findSection(typed: string[]): Lookup<PublishedSection> {
    return this.best(this.published.sections, typed);
  }

  sectionAt(typed: string[]): PublishedSection | null {
    const lookup = this.findSection(typed);

    return "found" in lookup ? lookup.found : null;
  }

  entryNameFor(
    path: string[],
    identityValueOf: (identity: string) => string,
  ): string {
    for (const section of this.published.sections) {
      if (section.shape === "list-entry" && section.identity !== undefined) {
        const name = identityValueOf(section.identity);

        if (name !== "" && "found" in this.findSection([...path, name])) {
          return name;
        }
      }
    }

    return "";
  }

  private best<T extends { segments: Segment[]; owner: string; key: string }>(
    candidates: T[],
    typed: string[],
  ): Lookup<T> {
    const hits = candidates.filter(
      (candidate) => KeyPattern.of(candidate.segments).match(typed).matched,
    );

    if (hits.length === 0) {
      const misses = candidates.flatMap((candidate) => {
        const outcome = KeyPattern.of(candidate.segments).match(typed);

        return !outcome.matched && outcome.miss !== null ? [outcome.miss] : [];
      });

      return { reason: misses[0] ?? "no such key" };
    }

    const top = Math.max(
      ...hits.map((hit) => KeyPattern.of(hit.segments).literals()),
    );
    const winners = hits.filter(
      (hit) => KeyPattern.of(hit.segments).literals() === top,
    );

    if (winners.length > 1) {
      const [a, b] = winners as [T, T];

      throw new InvalidRequest([
        `the key schemas publish keys that match ${typed.join(".")} equally: ${a.key} (${a.owner}) and ${b.key} (${b.owner})`,
      ]);
    }

    return { found: winners[0] as T };
  }
}
