import {
  type Gap,
  InstallAdvice,
} from "../../../domain/sensing/gap.value-object.js";
import type { ProgramGapsInput } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { Sensors } from "../../../domain/sensing/sensors.port.js";
import type { FindProgramGaps } from "./find-program-gaps.port.js";

export class FindProgramGapsUseCase implements FindProgramGaps {
  constructor(private readonly sensors: Pick<Sensors, "probe">) {}

  find(input: ProgramGapsInput): Gap[] {
    return input.sensors.flatMap((sensor) => {
      const program = sensor.manifest?.[0];

      if (program === undefined) {
        return [];
      }

      const runs = sensor.command[0] ?? program;

      return this.sensors.probe(runs, ["--version"]).started
        ? []
        : [
            {
              id: `sensors:missing:${sensor.name}`,
              line: `${program} is not installed`,
              needs: [sensor.name],
              fix: new InstallAdvice(input.install).fixFor(program),
            },
          ];
    });
  }
}
