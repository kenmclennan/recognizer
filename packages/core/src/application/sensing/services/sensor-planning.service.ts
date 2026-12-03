import { InvalidRequest } from "../../../domain/invalid-request.js";
import { InstalledSensors } from "../../../domain/plugins/installed-sensors.value-object.js";
import { PluginProgram } from "../../../domain/plugins/plugin-program.value-object.js";
import { SensorCommand } from "../../../domain/plugins/sensor-command.value-object.js";
import type { SelectionFiles } from "../../../domain/sensing/selection-files.port.js";
import type {
  PlannedSensor,
  SensorPlan,
  SensorPlanInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import type { SensorProgram } from "../../../domain/sensing/sensors.port.js";
import { SuiteSelection } from "../../../domain/sensing/suite-selection.specification.js";

export class SensorPlanningService {
  constructor(private readonly files: SelectionFiles) {}

  plan(input: SensorPlanInput): SensorPlan {
    const { selected } = input.selection;
    const installed = new InstalledSensors(input.selection.installed);
    const broken = new Map(
      (installed.read.registeredUnreadable ?? []).map((one) => [
        one.name,
        one.reason,
      ]),
    );
    const configured = (input.config?.suites() ?? []).map(
      (suite) => suite.name,
    );
    const parsed =
      input.suitesFile === undefined
        ? {}
        : SuiteSelection.of(
            this.suitesValue(input.suitesFile),
            configured,
            selected.map((one) => {
              const unreadable = this.unreadableReason(one, installed, broken);

              return {
                name: one.name,
                runsTests:
                  broken.has(one.name) || installed.runsTests(one.command),
                ...(unreadable === undefined ? {} : { unreadable }),
              };
            }),
          ).chosen;
    const explicit: Record<string, string[]> = { ...parsed };

    if (Array.isArray(input.sense)) {
      for (const one of input.sense) {
        if (one.suites !== undefined && explicit[one.name] === undefined) {
          explicit[one.name] = [...one.suites];
        }
      }
    }

    const chosen: Record<string, string[]> = {};

    for (const one of selected.filter((entry) =>
      installed.runsTests(entry.command),
    )) {
      const names = explicit[one.name] ?? configured;

      chosen[one.name] = configured.filter((name) => names.includes(name));
    }

    const { modulesFile } = input;
    const scoped = (command: SensorCommand): SensorCommand =>
      modulesFile !== undefined && installed.isScoped(command.words)
        ? new SensorCommand([
            ...command.list(),
            "--modules",
            this.files.absolute(modulesFile),
          ])
        : command;
    const withSuites = (name: string, command: SensorCommand): string[] => {
      const names = explicit[name];

      return names !== undefined && installed.runsTests(command.words)
        ? [...command.list(), "--suites", JSON.stringify(chosen[name] ?? names)]
        : command.list();
    };

    const planned: PlannedSensor[] = selected.map(
      ({ name, command, manifest }) => {
        const reason = manifest === undefined ? undefined : broken.get(name);
        const words = new SensorCommand(command);

        return {
          name,
          command: withSuites(name, scoped(words)),
          runsTests: installed.runsTests(words.words),
          scoped: installed.isScoped(words.words),
          ...(manifest === undefined ? {} : { manifest }),
          ...(reason === undefined ? {} : { broken: { reason } }),
        };
      },
    );

    return { selected: planned, chosen };
  }

  private suitesValue(file: string): unknown {
    const read = this.files.readJson(file);

    if (read.kind === "unreadable") {
      throw new InvalidRequest([
        `cannot read --suites file ${file}: ${read.reason}`,
      ]);
    }

    if (read.kind === "invalid") {
      throw SuiteSelection.invalidJson(read.reason);
    }

    return read.value;
  }

  private unreadableReason(
    sensor: SensorProgram,
    installed: InstalledSensors,
    broken: ReadonlyMap<string, string>,
  ): string | undefined {
    if (
      broken.has(sensor.name) ||
      installed.entryFor(sensor.command) !== undefined
    ) {
      return undefined;
    }

    const program = new PluginProgram("sensor", sensor.name).text();

    return `${program} is not installed: install ${program}`;
  }
}
