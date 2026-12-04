import type { DocumentCommit } from "../analysis/document-commit.value-object.js";

export type MissedReason = "excluded" | "unowned" | "unknown";

export interface MissedModules {
  readonly sensor: string;
  readonly reason: MissedReason;
  readonly modules: readonly string[];
  readonly languages?: readonly string[];
}

export interface MissedScan {
  readonly commit: DocumentCommit | null;
  readonly modified: boolean;
  readonly languageOf: ReadonlyMap<string, string>;
}

export interface MissedUnknownFiles {
  readonly commit: DocumentCommit;
  readonly modified: boolean;
  readonly languages: readonly string[];
  readonly files: readonly string[];
}

export interface MissedSensor {
  readonly name: string;
  readonly excluded?: readonly string[];
  readonly unowned?: readonly string[];
  readonly unknown?: MissedUnknownFiles;
}

export interface MissedInput {
  readonly scope: readonly string[];
  readonly scanned: ReadonlySet<string>;
  readonly gaps: Readonly<Record<string, string[]>>;
  readonly never: readonly string[];
  readonly changed: readonly string[];
  readonly scan: MissedScan;
  readonly sensors: readonly MissedSensor[];
}

export class MissedModulesSearch {
  constructor(private readonly input: MissedInput) {}

  private unknownEntry(sensor: MissedSensor): MissedModules[] {
    const { scope, scanned, changed, scan } = this.input;
    const { unknown } = sensor;

    if (unknown === undefined) {
      return [];
    }

    if (
      scan.commit === null ||
      !unknown.commit.equals(scan.commit) ||
      unknown.modified !== scan.modified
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

    const languages = new Set(named.map((id) => scan.languageOf.get(id)));

    return [
      {
        sensor: sensor.name,
        reason: "unknown",
        modules: named,
        languages: unknown.languages.filter((language) =>
          languages.has(language),
        ),
      },
    ];
  }

  found(): MissedModules[] {
    const { input } = this;
    const { scope, scanned, gaps, never } = input;
    const found = input.sensors.flatMap((sensor) => this.unknownEntry(sensor));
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
}
