import type { MissedModules } from "../../domain/missed-modules.js";

export interface MissedStructure {
  document: {
    commit: string;
    modified: boolean;
    unknownFiles?: {
      languages: readonly string[];
      files: readonly string[];
    };
  } | null;
  commit: string | null;
  modified: boolean;
  languageOf: ReadonlyMap<string, string>;
}

export interface MissedSensor {
  name: string;
  excluded?: readonly string[];
  unowned?: readonly string[];
}

export interface MissedInput {
  scope: string[];
  scanned: ReadonlySet<string>;
  gaps: Readonly<Record<string, string[]>>;
  never: readonly string[];
  changed: readonly string[];
  structure: MissedStructure;
  sensors: readonly MissedSensor[];
}

function unknownEntry(input: MissedInput): MissedModules[] {
  const { scope, scanned, changed, structure } = input;
  const { document } = structure;
  const unknown = document?.unknownFiles;

  if (document === null || unknown === undefined) {
    return [];
  }

  if (
    document.commit !== structure.commit ||
    document.modified !== structure.modified
  ) {
    return [];
  }

  const listed = new Set(unknown.files);
  const pending = new Set(changed);
  const named = scope.filter(
    (id) => listed.has(id) && scanned.has(id) && !pending.has(id),
  );

  if (named.length === 0) {
    return [];
  }

  const languages = new Set(named.map((id) => structure.languageOf.get(id)));

  return [
    {
      sensor: "structure",
      reason: "unknown",
      modules: named,
      languages: unknown.languages.filter((language) =>
        languages.has(language),
      ),
    },
  ];
}

export function missedModules(input: MissedInput): MissedModules[] {
  const { scope, scanned, gaps, never } = input;
  const found = unknownEntry(input);
  const skipped = new Set(never);

  for (const sensor of input.sensors) {
    if (skipped.has(sensor.name)) {
      continue;
    }

    const gap = new Set(gaps[sensor.name] ?? []);

    for (const reason of ["excluded", "unowned"] as const) {
      const listed = sensor[reason];

      if (listed === undefined) {
        continue;
      }

      const files = new Set(listed);
      const named = scope.filter(
        (id) => files.has(id) && scanned.has(id) && !gap.has(id),
      );

      if (named.length > 0) {
        found.push({ sensor: sensor.name, reason, modules: named });
      }
    }
  }

  return found;
}
