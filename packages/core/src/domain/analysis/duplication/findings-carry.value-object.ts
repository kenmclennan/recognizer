import type { DuplicationSettings } from "../../duplication-settings.js";
import type { SensorFindings } from "../../sensing/sensor-findings.value-object.js";
import type { StructureSettings } from "../../structure-settings.js";

export class FindingsCarry {
  constructor(readonly settings: StructureSettings) {}

  carried(
    stored: SensorFindings | null,
    fresh: SensorFindings,
  ): SensorFindings {
    const settings = this.settings;

    if (
      stored === null ||
      stored.sensor.version !== fresh.sensor.version ||
      stored.commit !== fresh.commit ||
      !this.sameInputs(stored.inputs, fresh.inputs)
    ) {
      return fresh;
    }

    const carryDuplication =
      settings.duplication !== false &&
      this.sameSettings(stored.settings.duplication, settings.duplication);
    const carryComplexity = this.sameComplexity(stored);

    if (!carryDuplication && !carryComplexity) {
      return fresh;
    }

    return {
      ...fresh,
      settings: {
        ...fresh.settings,
        ...(carryDuplication && settings.duplication !== false
          ? { duplication: { ...settings.duplication } }
          : {}),
        ...(carryComplexity
          ? { complexity_limit: settings.complexity_limit }
          : {}),
      },
      findings: [
        ...fresh.findings,
        ...stored.findings.filter(
          (finding) =>
            (carryDuplication && finding.kind === "duplication") ||
            (carryComplexity && finding.kind === "complexity"),
        ),
      ],
    };
  }

  private sameSettings(
    stored: unknown,
    settings: DuplicationSettings,
  ): boolean {
    if (typeof stored !== "object" || stored === null) {
      return false;
    }

    const found = stored as Record<string, unknown>;

    return (
      found.threshold === settings.threshold &&
      found.min_lines === settings.min_lines &&
      found.pair_min_lines === settings.pair_min_lines &&
      found.min_nodes === settings.min_nodes
    );
  }

  private sameInputs(
    a: Record<string, string> | undefined,
    b: Record<string, string> | undefined,
  ): boolean {
    const entries = (inputs: Record<string, string> | undefined) =>
      JSON.stringify(
        Object.entries(inputs ?? {}).sort(([x], [y]) =>
          x < y ? -1 : x > y ? 1 : 0,
        ),
      );

    return entries(a) === entries(b);
  }

  private sameComplexity(stored: SensorFindings): boolean {
    return (
      this.settings.warnings.complexity &&
      stored.settings.complexity_limit === this.settings.complexity_limit
    );
  }
}
