import { KeyTemplate } from "./key-template.value-object.js";

export interface RetiredSetting {
  readonly key: string;
  readonly reason: string;
}

export class SettingLeaves {
  private constructor(
    private readonly value: unknown,
    private readonly trail: readonly string[],
  ) {}

  static of(document: unknown): SettingLeaves {
    return new SettingLeaves(document, []);
  }

  static under(value: unknown, trail: readonly string[]): SettingLeaves {
    return new SettingLeaves(value, trail);
  }

  keys(): string[] {
    const value = this.value;

    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return Object.entries(value).flatMap(([name, inner]) =>
        SettingLeaves.under(inner, [...this.trail, name]).keys(),
      );
    }

    return this.trail.length === 0 ? [] : [this.trail.join(".")];
  }

  retiredBy(
    keys: readonly { key: string; retired?: string }[],
  ): RetiredSetting[] {
    const retired = keys.filter(
      (entry): entry is { key: string; retired: string } =>
        entry.retired !== undefined,
    );

    return this.keys().flatMap((set) => {
      const hit = retired.find((entry) =>
        KeyTemplate.of(entry.key).covers(set),
      );

      return hit === undefined ? [] : [{ key: set, reason: hit.retired }];
    });
  }
}
