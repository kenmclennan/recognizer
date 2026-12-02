import { InvalidRequest } from "../invalid-request.js";
import {
  AppSettingValues,
  CORE_DESCRIBING_KEYS,
  type PublishedValue,
} from "./app-setting-values.specification.js";
import type { AppSettingsRepository } from "./app-settings.repository.js";
import { StoredSection } from "./stored-section.value-object.js";

type Section = Record<string, unknown>;

export interface StoredSettings {
  readonly editor: string;
  readonly describing: Section;
  readonly setup: Section;
}

export interface AppSettings {
  readonly editor: string;
  readonly describing: {
    batch_size: number;
    confirm_above_usd: number;
    published: Record<string, PublishedValue>;
  };
  readonly setup: { model: string };
}

export interface PublishedDefaults {
  describerSettings(): readonly unknown[];
}

export type StoredRead =
  | { problem: null; stored: StoredSettings }
  | { problem: string; stored: null };

export type SettingsRead =
  | { problem: null; settings: AppSettings }
  | { problem: string; settings: null };

export type SavedSettings =
  | { problem: null; object: Section }
  | { problem: string; object: null };

export class StoredAppSettings {
  private constructor(
    private readonly object: Section | null,
    private readonly values: AppSettingValues,
  ) {}

  static of(object: Section | null): StoredAppSettings {
    return new StoredAppSettings(object, AppSettingValues.machine());
  }

  static loadedFrom(repository: AppSettingsRepository): StoredAppSettings {
    return StoredAppSettings.of(repository.load());
  }

  stored(): StoredRead {
    const object = this.object;

    if (object === null) {
      return {
        problem: null,
        stored: { editor: "", describing: {}, setup: {} },
      };
    }

    const held = object.editor;

    if (held !== undefined && held !== null && typeof held !== "string") {
      return {
        problem: "editor in config.json must be a string",
        stored: null,
      };
    }

    const describing = this.sectionProblem(
      { ...object, describing: this.normalisedDescribing(object) },
      "describing",
      [],
      ["batch_size", "confirm_above_usd"],
    );

    if (describing.section === null) {
      return { problem: describing.problem, stored: null };
    }

    const setup = this.sectionProblem(object, "setup", ["model"], []);

    if (setup.section === null) {
      return { problem: setup.problem, stored: null };
    }

    return {
      problem: null,
      stored: {
        editor: typeof held === "string" ? held.trim() : "",
        describing: describing.section,
        setup: setup.section,
      },
    };
  }

  describing(): Section {
    const stored =
      this.object === null ? undefined : this.normalisedDescribing(this.object);

    if (stored === undefined || stored === null) {
      return {};
    }

    const problem = this.values.describingProblem(stored);

    if (problem !== null) {
      throw new InvalidRequest([
        problem.replace(/^(\S+)/, "$1 in config.json"),
      ]);
    }

    return stored as Section;
  }

  read(published: PublishedDefaults, withDefaults: boolean): SettingsRead {
    const read = this.stored();

    if (read.stored === null) {
      return { problem: read.problem, settings: null };
    }

    const { stored } = read;
    const problem = this.values.appSettingsProblem({
      describing: stored.describing,
      setup: stored.setup,
    });

    if (problem !== null) {
      return { problem, settings: null };
    }

    const section = StoredSection.of(stored.describing);
    const storedPublished = section.describerValues(
      this.storedPublishedEntries(stored.describing),
    );
    const filled = withDefaults
      ? section.describerValues(published.describerSettings())
      : {};

    return {
      problem: null,
      settings: {
        editor: stored.editor,
        describing: {
          ...section.describingValues(),
          published: { ...filled, ...storedPublished },
        },
        setup: StoredSection.of(stored.setup).setupValues(),
      },
    };
  }

  saved(settings: AppSettings, published: PublishedDefaults): SavedSettings {
    if (/[\r\n]/.test(settings.editor)) {
      return { problem: "the editor must be a single line", object: null };
    }

    const incoming = this.describingJson(settings.describing);
    const problem = this.values.appSettingsProblem({
      describing: incoming,
      setup: { model: settings.setup.model },
    });

    if (problem !== null) {
      return { problem, object: null };
    }

    const baseline = this.read(published, true);

    if (baseline.settings === null) {
      return { problem: baseline.problem, object: null };
    }

    const object: Section = { ...(this.object ?? {}) };
    const editor = settings.editor.trim();

    if (editor === "") {
      delete object.editor;
    } else {
      object.editor = editor;
    }

    delete object.scanning;

    this.putSection(
      object,
      "describing",
      this.changedKeys(
        this.normalisedDescribing(object),
        incoming,
        this.describingJson(baseline.settings.describing),
      ),
    );
    this.putSection(
      object,
      "setup",
      this.changedKeys(
        object.setup,
        { model: settings.setup.model },
        { model: baseline.settings.setup.model },
      ),
    );

    return { problem: null, object };
  }

  private isRecord(value: unknown): value is Section {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private withDescribingAliases(inner: Section): Section {
    const normal: Section = {};

    for (const [key, value] of Object.entries(inner)) {
      const name = describingAliases[key];

      if (name === undefined) {
        normal[key] = value;
      } else if (!(name in inner)) {
        normal[name] = value;
      }
    }

    return normal;
  }

  private normalisedDescribing(object: Section): unknown {
    const inner = object.describing;

    return this.isRecord(inner) ? this.withDescribingAliases(inner) : inner;
  }

  private sectionProblem(
    object: Section,
    key: string,
    strings: string[],
    numbers: string[],
  ): { section: Section; problem: null } | { section: null; problem: string } {
    const inner = object[key];

    if (inner === undefined || inner === null) {
      return { section: {}, problem: null };
    }

    if (!this.isRecord(inner)) {
      return {
        section: null,
        problem: `${key} in config.json must be an object`,
      };
    }

    for (const name of strings) {
      if (name in inner && typeof inner[name] !== "string") {
        return {
          section: null,
          problem: `${key}.${name} in config.json must be a string`,
        };
      }
    }

    for (const name of numbers) {
      if (name in inner && typeof inner[name] !== "number") {
        return {
          section: null,
          problem: `${key}.${name} in config.json must be a number`,
        };
      }
    }

    return { section: inner, problem: null };
  }

  private describingJson(describing: AppSettings["describing"]): Section {
    return {
      ...describing.published,
      batch_size: describing.batch_size,
      confirm_above_usd: describing.confirm_above_usd,
    };
  }

  private changedKeys(
    existing: unknown,
    given: Section,
    baseline: Section,
  ): Section {
    const stored = this.isRecord(existing) ? existing : {};
    const kept: Section = {};

    for (const [key, value] of Object.entries(given)) {
      if (key in stored || baseline[key] !== value) {
        kept[key] = value;
      }
    }

    return kept;
  }

  private putSection(object: Section, key: string, value: Section): void {
    if (Object.keys(value).length === 0) {
      delete object[key];
    } else {
      object[key] = value;
    }
  }

  private storedPublishedEntries(describing: Section): unknown[] {
    return Object.keys(describing)
      .filter((key) => !CORE_DESCRIBING_KEYS.includes(key))
      .map((key) => ({ key, scope: "machine" }));
  }
}

const describingAliases: Record<string, string> = {
  batchSize: "batch_size",
  confirmAboveUsd: "confirm_above_usd",
};
