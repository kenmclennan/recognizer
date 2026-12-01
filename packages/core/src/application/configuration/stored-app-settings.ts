import {
  appSettingsProblem,
  CORE_DESCRIBING_KEYS,
  describerValues,
  describingProblem,
  describingValues,
  type PublishedValue,
  setupValues,
} from "../../domain/configuration/app-settings.js";
import type { AppSettingsRepository } from "../../domain/configuration/app-settings-repository.js";
import { InvalidRequest } from "../../domain/invalid-request.js";

type Section = Record<string, unknown>;

export interface StoredSettings {
  editor: string;
  describing: Section;
  setup: Section;
}

export interface AppSettings {
  editor: string;
  describing: {
    batch_size: number;
    confirm_above_usd: number;
    published: Record<string, PublishedValue>;
  };
  setup: { model: string };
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

function isRecord(value: unknown): value is Section {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const describingAliases: Record<string, string> = {
  batchSize: "batch_size",
  confirmAboveUsd: "confirm_above_usd",
};

function withDescribingAliases(inner: Section): Section {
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

function normalisedDescribing(object: Section): unknown {
  const inner = object.describing;

  return isRecord(inner) ? withDescribingAliases(inner) : inner;
}

function sectionProblem(
  object: Section,
  key: string,
  strings: string[],
  numbers: string[],
): { section: Section; problem: null } | { section: null; problem: string } {
  const inner = object[key];

  if (inner === undefined || inner === null) {
    return { section: {}, problem: null };
  }

  if (!isRecord(inner)) {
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

export function readStoredSettings(object: Section | null): StoredRead {
  if (object === null) {
    return { problem: null, stored: { editor: "", describing: {}, setup: {} } };
  }

  const held = object.editor;

  if (held !== undefined && held !== null && typeof held !== "string") {
    return { problem: "editor in config.json must be a string", stored: null };
  }

  const describing = sectionProblem(
    { ...object, describing: normalisedDescribing(object) },
    "describing",
    [],
    ["batch_size", "confirm_above_usd"],
  );

  if (describing.section === null) {
    return { problem: describing.problem, stored: null };
  }

  const setup = sectionProblem(object, "setup", ["model"], []);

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

export function storedDescribing(object: Section | null): Section {
  const stored = object === null ? undefined : normalisedDescribing(object);

  if (stored === undefined || stored === null) {
    return {};
  }

  const problem = describingProblem(stored);

  if (problem !== null) {
    throw new InvalidRequest([problem.replace(/^(\S+)/, "$1 in config.json")]);
  }

  return stored as Section;
}

export function readAppSettings(
  repository: AppSettingsRepository,
  published: PublishedDefaults,
  withDefaults: boolean,
): SettingsRead {
  const read = readStoredSettings(repository.load());

  if (read.stored === null) {
    return { problem: read.problem, settings: null };
  }

  const { stored } = read;
  const problem = appSettingsProblem({
    describing: stored.describing,
    setup: stored.setup,
  });

  if (problem !== null) {
    return { problem, settings: null };
  }

  const storedPublished = describerValues(
    stored.describing,
    storedPublishedEntries(stored.describing),
  );
  const filled = withDefaults
    ? describerValues(stored.describing, published.describerSettings())
    : {};

  return {
    problem: null,
    settings: {
      editor: stored.editor,
      describing: {
        ...describingValues(stored.describing),
        published: { ...filled, ...storedPublished },
      },
      setup: setupValues(stored.setup),
    },
  };
}

function describingJson(describing: AppSettings["describing"]): Section {
  return {
    ...describing.published,
    batch_size: describing.batch_size,
    confirm_above_usd: describing.confirm_above_usd,
  };
}

function changedKeys(
  existing: unknown,
  given: Section,
  baseline: Section,
): Section {
  const stored = isRecord(existing) ? existing : {};
  const kept: Section = {};

  for (const [key, value] of Object.entries(given)) {
    if (key in stored || baseline[key] !== value) {
      kept[key] = value;
    }
  }

  return kept;
}

function putSection(object: Section, key: string, value: Section): void {
  if (Object.keys(value).length === 0) {
    delete object[key];
  } else {
    object[key] = value;
  }
}

export function saveAppSettings(
  repository: AppSettingsRepository,
  settings: AppSettings,
  published: PublishedDefaults,
): { problem: string | null } {
  if (/[\r\n]/.test(settings.editor)) {
    return { problem: "the editor must be a single line" };
  }

  const incoming = describingJson(settings.describing);
  const problem = appSettingsProblem({
    describing: incoming,
    setup: { model: settings.setup.model },
  });

  if (problem !== null) {
    return { problem };
  }

  const baseline = readAppSettings(repository, published, true);

  if (baseline.settings === null) {
    return { problem: baseline.problem };
  }

  const object: Section = { ...(repository.load() ?? {}) };
  const editor = settings.editor.trim();

  if (editor === "") {
    delete object.editor;
  } else {
    object.editor = editor;
  }

  delete object.scanning;

  putSection(
    object,
    "describing",
    changedKeys(
      normalisedDescribing(object),
      incoming,
      describingJson(baseline.settings.describing),
    ),
  );
  putSection(
    object,
    "setup",
    changedKeys(
      object.setup,
      { model: settings.setup.model },
      { model: baseline.settings.setup.model },
    ),
  );

  repository.store(object);

  return { problem: null };
}

function storedPublishedEntries(describing: Section): unknown[] {
  return Object.keys(describing)
    .filter((key) => !CORE_DESCRIBING_KEYS.includes(key))
    .map((key) => ({ key, scope: "machine" }));
}

export function describingValuesFrom(
  stored: Section,
  published: readonly unknown[],
): {
  concurrentRuns: number;
  values: Record<string, PublishedValue>;
} {
  const values = describerValues(stored, published);

  for (const [key, value] of Object.entries(stored)) {
    if (
      !(key in values) &&
      !CORE_DESCRIBING_KEYS.includes(key) &&
      (typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean")
    ) {
      values[key] = value;
    }
  }

  return { concurrentRuns: describingValues(stored).batch_size, values };
}
