import { expandShortForms } from "./installed-sensors.js";

export interface ExpandedConfig {
  sensors?: Record<string, unknown>;
}

export function expandedConfigOf(document: unknown): unknown {
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  ) {
    return document;
  }

  const record = document as Record<string, unknown>;
  const sensors = expandShortForms(
    record.sensors as Record<string, unknown> | undefined,
  );

  return {
    ...record,
    ...(sensors === undefined ? {} : { sensors }),
  };
}
