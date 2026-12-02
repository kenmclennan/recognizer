import { corePublishedSensors } from "@recognizer/core";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStrings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function tickedWith(ticked: string[], published: boolean): string[] {
  const names = corePublishedSensors();

  if (!published) {
    return ticked.filter((name) => !names.includes(name));
  }

  return [...names.filter((name) => !ticked.includes(name)), ...ticked];
}

function entryOf(entry: unknown): unknown {
  if (!isRecord(entry) || !Object.hasOwn(entry, "analysis")) {
    return entry;
  }

  const { analysis, ...rest } = entry;
  const published = analysis ?? true;

  if (typeof published !== "boolean") {
    return undefined;
  }

  if (!isStrings(rest.ticked)) {
    return rest;
  }

  return { ...rest, ticked: tickedWith(rest.ticked, published) };
}

export function ticksDomainOf(document: unknown): unknown {
  if (!isRecord(document)) {
    return document;
  }

  const translated: Record<string, unknown> = {};

  for (const [folder, entry] of Object.entries(document)) {
    const one = entryOf(entry);

    if (one === undefined) {
      return null;
    }

    translated[folder] = one;
  }

  return translated;
}
