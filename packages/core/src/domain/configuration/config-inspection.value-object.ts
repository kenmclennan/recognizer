import type { PublishedKeyValues } from "./published-keys.value-object.js";
import {
  ANY_NAME,
  RETIRED_KEYS,
  type RetiredKey,
} from "./retired-keys.specification.js";
import { SettingLeaves } from "./setting-leaves.value-object.js";
import { SuiteSettings } from "./suite-settings.value-object.js";
import type { PublishedValues } from "./survey-answer.value-object.js";
import {
  type ThresholdsMigration,
  ThresholdsMigrations,
} from "./thresholds-migration.value-object.js";

export type { PublishedKeyValues, PublishedValues, ThresholdsMigration };

export interface EmptySection {
  readonly path: string[];
  readonly message: string;
}

export interface DuplicateSuite {
  readonly name: string;
  readonly message: string;
}

export class ConfigInspection {
  private constructor(private readonly document: unknown) {}

  static of(document: unknown): ConfigInspection {
    return new ConfigInspection(document);
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private cloned<T>(value: T): T {
    if (Array.isArray(value)) {
      return value.map((item) => this.cloned(item)) as T;
    }

    if (this.isPlainObject(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, this.cloned(item)]),
      ) as T;
    }

    return value;
  }

  private copy(): Record<string, unknown> {
    return this.cloned(this.document) as Record<string, unknown>;
  }

  private holds(trail: string[]): boolean {
    let at: unknown = this.document;

    for (const step of trail) {
      if (!this.isPlainObject(at) || !(step in at)) {
        return false;
      }

      at = at[step];
    }

    return true;
  }

  private concretePaths(trail: string[]): string[][] {
    const index = trail.indexOf(ANY_NAME);

    if (index === -1) {
      return this.holds(trail) ? [trail] : [];
    }

    const parent = trail.slice(0, index);
    let at: unknown = this.document;

    for (const step of parent) {
      if (!this.isPlainObject(at) || !(step in at)) {
        return [];
      }

      at = at[step];
    }

    if (!this.isPlainObject(at)) {
      return [];
    }

    return Object.keys(at).flatMap((name) =>
      this.concretePaths([...parent, name, ...trail.slice(index + 1)]),
    );
  }

  private withoutPaths(paths: string[][]): unknown {
    const copy = this.copy();

    for (const trail of paths) {
      let at: unknown = copy;

      for (const step of trail.slice(0, -1)) {
        at = (at as Record<string, unknown>)[step];
      }

      delete (at as Record<string, unknown>)[trail[trail.length - 1] as string];
    }

    return copy;
  }

  retiredKeys(): RetiredKey[] {
    return RETIRED_KEYS.flatMap((retired) =>
      this.concretePaths(retired.path).map((path) => ({
        ...retired,
        path,
        message: retired.message.replaceAll("<name>", path[1] ?? "<name>"),
      })),
    );
  }

  withoutRetiredKeys(): unknown {
    if (!this.isPlainObject(this.document)) {
      return this.document;
    }

    return this.withoutPaths(this.retiredKeys().map(({ path }) => path));
  }

  withoutRetiredKeysAndEmptiedSections(
    only: (retired: RetiredKey) => boolean = () => true,
  ): unknown {
    if (!this.isPlainObject(this.document)) {
      return this.document;
    }

    const copy = this.copy();

    for (const { path } of this.retiredKeys().filter(only)) {
      const trail: Record<string, unknown>[] = [copy];

      for (const step of path.slice(0, -1)) {
        trail.push(trail[trail.length - 1]?.[step] as Record<string, unknown>);
      }

      delete trail[trail.length - 1]?.[path[path.length - 1] as string];

      for (let depth = trail.length - 1; depth > 0; depth -= 1) {
        if (Object.keys(trail[depth] as object).length > 0) {
          break;
        }

        delete trail[depth - 1]?.[path[depth - 1] as string];
      }
    }

    return copy;
  }

  withoutToleratedKeys(): unknown {
    return this.withoutRetiredKeysAndEmptiedSections(
      (retired) => retired.tolerated === true,
    );
  }

  emptySections(): EmptySection[] {
    const document = this.document;

    if (!this.isPlainObject(document)) {
      return [];
    }

    const found: EmptySection[] = [];

    for (const [name, value] of Object.entries(document)) {
      if (value === null) {
        found.push({
          path: [name],
          message: `config ${name} is empty: delete the section or give it settings`,
        });
      }
    }

    if (!this.isPlainObject(document.sensors)) {
      return found;
    }

    for (const [name, value] of Object.entries(document.sensors)) {
      if (value === null) {
        found.push({
          path: ["sensors", name],
          message: `config sensors.${name} is empty: delete the section or give it settings`,
        });
      }
    }

    return found;
  }

  withoutEmptySections(): unknown {
    if (!this.isPlainObject(this.document)) {
      return this.document;
    }

    return this.withoutPaths(this.emptySections().map(({ path }) => path));
  }

  duplicateSuites(): DuplicateSuite[] {
    const document = this.document;

    if (!this.isPlainObject(document) || !Array.isArray(document.tests)) {
      return [];
    }

    const seen = new Set<string>();
    const found: DuplicateSuite[] = [];

    for (const suite of document.tests as { name?: unknown }[]) {
      const name = typeof suite?.name === "string" ? suite.name : "";

      if (name !== "" && seen.has(name)) {
        found.push({
          name,
          message: `config/tests the test suite name ${name} is used twice`,
        });
      }

      seen.add(name);
    }

    return found;
  }

  retiredSettings(keys: PublishedValues) {
    return SettingLeaves.of(this.document).retiredBy(keys);
  }

  unpublishedValues(keys: PublishedValues): string[] {
    return SuiteSettings.of(keys).unpublishedValues(this.document);
  }

  unpublishedSuiteKeys(keys: PublishedValues): string[] {
    return SuiteSettings.of(keys).unpublishedKeys(this.document);
  }

  toleratedMigration(
    prefix: (command: string) => string,
    keys: PublishedKeyValues,
  ): ThresholdsMigration | null {
    return ThresholdsMigrations.of(this.document, keys).migration(prefix);
  }
}
