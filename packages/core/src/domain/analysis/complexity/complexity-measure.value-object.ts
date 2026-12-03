import type { Warning } from "../warning.entity.js";

export class ComplexityMeasure {
  readonly warnings: readonly Warning[];

  constructor(
    warnings: readonly Warning[],
    readonly values: Readonly<Record<string, number>>,
  ) {
    const byId = new Map<string, Warning>();

    for (const warning of warnings) {
      if (!byId.has(warning.id)) {
        byId.set(warning.id, warning);
      }
    }

    this.warnings = [...byId.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
  }
}
