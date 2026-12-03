import { Baseline } from "../history/baseline.entity.js";
import type { Identity } from "../history/baseline-entry.value-object.js";
import { Candidate } from "../history/candidate.value-object.js";
import type { SensorFindings } from "../sensing/sensor-findings.value-object.js";
import { PluginName } from "../shared/plugin-name.value-object.js";
import type { Finding } from "./finding.entity.js";
import { DuplicationRanking } from "./finding-text.value-object.js";
import { Violation } from "./violation.entity.js";
import { Warning } from "./warning.entity.js";

export type ReportedWarning =
  | { type: "warning"; value: Warning }
  | { type: "finding"; value: Finding };

export class CheckedFinding {
  constructor(
    private readonly builtInSensor: PluginName,
    private readonly sensor: PluginName | null,
    private readonly record: Finding,
  ) {}

  candidate(): Candidate {
    const record = this.record;
    const edges = record.dependencies ?? [];
    const rule = edges[0]?.rules?.[0];

    if (
      this.fromBuiltInSensor() &&
      record.kind === "rule-violation" &&
      rule !== undefined &&
      edges.every((edge) => edge.kind !== undefined && edge.lines !== undefined)
    ) {
      const from = (edges[0] as { from: string }).from;
      const entries: Identity[] = edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        kind: edge.kind as string,
      }));

      return new Candidate({
        entries,
        keys: entries.map((entry) => Baseline.keyOf(entry)),
        value: {
          type: "violation",
          value: {
            violation: new Violation({
              file: from,
              rule,
              dependencies: edges.map((edge) => ({
                to: edge.to,
                kind: edge.kind as string,
                lines: [...new Set(edge.lines as number[])].sort(
                  (a, b) => a - b,
                ),
              })),
            }),
            grown: false,
          },
        },
      });
    }

    return new Candidate({
      entries: [{ id: record.id }],
      keys: [Baseline.keyOf({ id: record.id })],
      value: { type: "other", value: record },
    });
  }

  warning(): ReportedWarning {
    if (this.fromBuiltInSensor()) {
      const warning = Warning.ofFinding(this.record);

      if (warning !== null) {
        return { type: "warning", value: warning };
      }
    }

    return { type: "finding", value: this.record };
  }

  private fromBuiltInSensor(): boolean {
    return this.sensor !== null && this.sensor.equals(this.builtInSensor);
  }
}

export class CheckedFindings {
  constructor(
    private readonly builtInSensor: PluginName,
    private readonly documents: readonly SensorFindings[],
  ) {}

  candidates(): Candidate[] {
    return this.documents.flatMap((document) =>
      document.findings
        .filter((record) => record.severity === "violation")
        .map((record) =>
          new CheckedFinding(
            this.builtInSensor,
            PluginName.parse(document.sensor.name),
            record,
          ).candidate(),
        ),
    );
  }

  warnings(): ReportedWarning[] {
    return this.documents.flatMap((document) =>
      new DuplicationRanking(document.findings)
        .ranked()
        .filter((record) => record.severity === "warning")
        .map((record) =>
          new CheckedFinding(
            this.builtInSensor,
            PluginName.parse(document.sensor.name),
            record,
          ).warning(),
        ),
    );
  }
}
