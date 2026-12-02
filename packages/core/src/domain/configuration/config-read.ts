export type ConfigSection = "scanners" | "sensors" | "tests";
export type ConfigRead = "all" | readonly ConfigSection[];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readsAnyConfig(read: ConfigRead): boolean {
  return read === "all" || read.length > 0;
}

export function readsSensors(read: ConfigRead): boolean {
  return read === "all" || read.includes("sensors");
}

export function projectedConfig(document: unknown, read: ConfigRead): unknown {
  if (read === "all" || !isPlainObject(document)) {
    return document;
  }

  const keep = new Set<string>(read);

  if (keep.has("sensors")) {
    keep.add("tests");
  }

  return Object.fromEntries(
    Object.entries(document).filter(([key]) => keep.has(key)),
  );
}
