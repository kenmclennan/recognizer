import { corePublishedSensors } from "../../domain/configuration/published-keys.js";
import type {
  ScanTicksRepository,
  StoredTicks,
} from "../../domain/configuration/scan-ticks-repository.js";

export interface SuiteTicks {
  ticked: string[];
  known: string[];
}

export interface StoredScanTicks {
  describe: boolean;
  analysis: boolean;
  ticked: string[];
  onlyView: boolean;
  remembered: boolean;
  suites: Record<string, SuiteTicks>;
  folds: string[];
}

export interface ScanTicksWrite {
  describe: boolean;
  analysis?: boolean | null;
  ticked: string[];
  onlyView: boolean;
  suites?: Record<string, SuiteTicks> | null;
  folds?: string[] | null;
}

const NONE: StoredScanTicks = {
  describe: false,
  analysis: true,
  ticked: [],
  onlyView: false,
  remembered: false,
  suites: {},
  folds: [],
};

interface HeldTicks {
  stored: StoredTicks;
  sensors: boolean | null;
  legacy: boolean;
}

function isStrings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function suitesOf(value: unknown): Record<string, SuiteTicks> | null {
  if (value === undefined) {
    return {};
  }

  if (!isRecord(value)) {
    return null;
  }

  const suites: Record<string, SuiteTicks> = {};

  for (const [name, suite] of Object.entries(value)) {
    if (
      !isRecord(suite) ||
      !isStrings(suite.ticked) ||
      !isStrings(suite.known)
    ) {
      return null;
    }

    suites[name] = { ticked: suite.ticked, known: suite.known };
  }

  return suites;
}

function heldEntry(value: unknown): HeldTicks | null {
  if (!isRecord(value)) {
    return null;
  }

  const legacy = Object.hasOwn(value, "analysis");
  const analysis = value.analysis ?? true;
  const onlyView = value.only_view ?? false;
  const folds = value.folds ?? [];
  const suites = suitesOf(value.suites);
  const sensors = value.sensors ?? null;

  if (
    typeof value.describe !== "boolean" ||
    !isStrings(value.ticked) ||
    typeof analysis !== "boolean" ||
    typeof onlyView !== "boolean" ||
    !isStrings(folds) ||
    suites === null ||
    (sensors !== null && typeof sensors !== "boolean")
  ) {
    return null;
  }

  return {
    stored: {
      describe: value.describe,
      ...(legacy ? { analysis } : {}),
      ticked: value.ticked,
      only_view: onlyView,
      suites,
      folds,
    },
    sensors,
    legacy,
  };
}

function loadedTicks(
  repository: ScanTicksRepository,
): Record<string, HeldTicks> {
  const loaded = repository.load();

  if (!isRecord(loaded)) {
    return {};
  }

  const all: Record<string, HeldTicks> = {};

  for (const [folder, value] of Object.entries(loaded)) {
    const entry = heldEntry(value);

    if (entry === null) {
      return {};
    }

    all[folder] = entry;
  }

  return all;
}

function visibleTicked(held: HeldTicks): string[] {
  if (held.sensors === false) {
    return [];
  }

  const { ticked, analysis } = held.stored;

  if (!held.legacy) {
    return ticked;
  }

  const published = corePublishedSensors();

  if (analysis === false) {
    return ticked.filter((name) => !published.includes(name));
  }

  return [...published.filter((name) => !ticked.includes(name)), ...ticked];
}

export function readScanTicks(
  repository: ScanTicksRepository,
  folder: string,
): StoredScanTicks {
  const all = loadedTicks(repository);

  if (!Object.hasOwn(all, folder)) {
    return NONE;
  }

  const held = all[folder];

  if (held === undefined) {
    return NONE;
  }

  const { stored } = held;

  return {
    describe: stored.describe,
    analysis: stored.analysis ?? true,
    ticked: visibleTicked(held),
    onlyView: stored.only_view,
    remembered: true,
    suites: stored.suites,
    folds: stored.folds,
  };
}

export function writeScanTicks(
  repository: ScanTicksRepository,
  folder: string,
  ticks: ScanTicksWrite,
): void {
  const all: Record<string, StoredTicks> = {};

  for (const [key, held] of Object.entries(loadedTicks(repository))) {
    all[key] = { ...held.stored, ticked: visibleTicked(held) };
  }

  all[folder] = {
    describe: ticks.describe,
    ...(typeof ticks.analysis === "boolean"
      ? { analysis: ticks.analysis }
      : {}),
    ticked: ticks.ticked,
    only_view: ticks.onlyView,
    suites: ticks.suites ?? {},
    folds: ticks.folds ?? [],
  };

  const sorted: Record<string, StoredTicks> = {};

  for (const key of Object.keys(all).sort()) {
    const entry = all[key];

    if (entry !== undefined) {
      sorted[key] = entry;
    }
  }

  repository.store(sorted);
}
