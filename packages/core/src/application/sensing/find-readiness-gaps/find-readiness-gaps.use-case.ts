import { Sensor } from "../../../domain/plugins/sensor.entity.js";
import {
  type Gap,
  OutsideFix,
} from "../../../domain/sensing/gap.value-object.js";
import type { ReadinessInput } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { Sensors } from "../../../domain/sensing/sensors.port.js";
import type { FindReadinessGaps } from "./find-readiness-gaps.port.js";

export class FindReadinessGapsUseCase implements FindReadinessGaps {
  constructor(
    private readonly sensors: Pick<
      Sensors,
      "readManifest" | "runCheck" | "parseCheck"
    >,
  ) {}

  find({ root, commit, sensors, limits }: ReadinessInput): Gap[] {
    if (commit === null) {
      return [];
    }

    return sensors
      .map((fields) =>
        new Sensor(fields).report(
          root,
          {},
          (command) => this.sensors.readManifest(limits, command),
          (words, options) => this.sensors.runCheck(words, options),
          (text) => this.sensors.parseCheck(text),
        ),
      )
      .flatMap((report) =>
        report.gaps.map((gap) => ({
          id: `${report.name}:${gap.suite ?? "config"}:${gap.code}`,
          line: gap.line,
          needs: [report.name],
          fix: new OutsideFix(`recognizer help sensors ${report.name}`),
        })),
      );
  }
}
