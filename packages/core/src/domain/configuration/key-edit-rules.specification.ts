import { EditSteps, type Step } from "./edit-step.value-object.js";
import { EditedKey } from "./edited-key.value-object.js";
import { KeyLookup } from "./key-lookup.value-object.js";
import {
  type PublishedKey,
  type PublishedKeys,
  type PublishedSection,
  REGISTRATION_KEY,
} from "./published-keys.value-object.js";

export type KeyResolution =
  | { found: PublishedKey }
  | { reason: string; isSection: boolean };

export type SectionResolution =
  | { found: PublishedSection }
  | { reason: string };

export class KeyEditRules {
  private constructor(private readonly published: PublishedKeys) {}

  static over(published: PublishedKeys): KeyEditRules {
    return new KeyEditRules(published);
  }

  isSatisfiedBy(typed: string[]): boolean {
    return "found" in this.resolveKey(typed);
  }

  resolveKey(typed: string[]): KeyResolution {
    const key = KeyLookup.of(this.published).findKey(typed);

    if ("found" in key) {
      return key;
    }

    const section = KeyLookup.of(this.published).findSection(typed);

    if ("found" in section) {
      return {
        reason: EditedKey.of(typed.join(".")).sectionRefusal(),
        isSection: true,
      };
    }

    return { reason: key.reason, isSection: false };
  }

  resolveSection(raw: string, typed: string[]): SectionResolution {
    const found = KeyLookup.of(this.published).findSection(typed);

    if ("found" in found) {
      return found;
    }

    const key = KeyLookup.of(this.published).findKey(typed);

    return {
      reason:
        "found" in key
          ? `${raw} is a key, not a section; remove it with --unset`
          : found.reason,
    };
  }

  stepsFor(typed: string[]): EditSteps {
    return EditSteps.from(
      typed.map((name, at): Step => {
        const found = KeyLookup.of(this.published).findSection(
          typed.slice(0, at + 1),
        );

        if ("found" in found && found.found.shape === "list-entry") {
          return {
            kind: "entry",
            identity: found.found.identity as string,
            name,
          };
        }

        return { kind: "key", name };
      }),
      this.published,
    );
  }

  registrationConflict(
    typed: string[],
    entry: PublishedKey,
    names: string[],
  ): string | null {
    if (!this.published.keys.some((key) => key.key === REGISTRATION_KEY)) {
      return null;
    }

    const parent = KeyLookup.of(this.published).findSection(typed.slice(0, -1));

    if (!("found" in parent) || parent.found.shape !== "map-entry") {
      return null;
    }

    if (entry.key === REGISTRATION_KEY) {
      return names.some((name) => name !== "command")
        ? `${typed.slice(0, -1).join(".")} holds settings; a registration is either settings or a command`
        : null;
    }

    return names.includes("command")
      ? `${typed.slice(0, -1).join(".")} is registered with a command; a registration is either settings or a command`
      : null;
  }
}
