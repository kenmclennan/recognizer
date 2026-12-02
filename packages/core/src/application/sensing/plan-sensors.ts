import { InvalidRequest } from "../../domain/invalid-request.js";
import { InstalledSensors } from "../../domain/plugins/installed-sensors.value-object.js";
import { PluginProgram } from "../../domain/plugins/plugin-program.value-object.js";
import { parseSuiteSelection } from "../../domain/sensing/suite-selection.js";
import type { SensingPorts } from "./internal/sensing-ports.js";
import type {
  PlannedSensor,
  SensorPlan,
  SensorPlanInput,
} from "./ports/sensors.js";

export type { PlannedSensor, SensorPlan, SensorPlanInput };

function suitesText(ports: SensingPorts, file: string): string {
  const read = ports.files.read(file);

  if (!read.ok) {
    throw new InvalidRequest([
      `cannot read --suites file ${file}: ${read.reason}`,
    ]);
  }

  return read.text;
}

function unreadableReason(
  sensor: { name: string; command: string[] },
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

export function planSensors(
  ports: SensingPorts,
  input: SensorPlanInput,
): SensorPlan {
  const { selected } = input.selection;
  const installed = new InstalledSensors(input.selection.installed);
  const broken = new Map(
    (installed.read.registeredUnreadable ?? []).map((one) => [
      one.name,
      one.reason,
    ]),
  );
  const configured = (input.config?.suites() ?? []).map((suite) => suite.name);
  const parsed =
    input.suitesFile === undefined
      ? {}
      : parseSuiteSelection(
          suitesText(ports, input.suitesFile),
          configured,
          selected.map((one) => {
            const unreadable = unreadableReason(one, installed, broken);

            return {
              name: one.name,
              runsTests:
                broken.has(one.name) || installed.runsTests(one.command),
              ...(unreadable === undefined ? {} : { unreadable }),
            };
          }),
        );
  const explicit: Record<string, string[]> = { ...parsed };

  if (Array.isArray(input.sense)) {
    for (const one of input.sense) {
      if (one.suites !== undefined && explicit[one.name] === undefined) {
        explicit[one.name] = one.suites;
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
  const scoped = (command: string[]): string[] =>
    modulesFile !== undefined && installed.isScoped(command)
      ? [...command, "--modules", ports.files.absolute(modulesFile)]
      : command;
  const withSuites = (name: string, command: string[]): string[] => {
    const names = explicit[name];

    return names !== undefined && installed.runsTests(command)
      ? [...command, "--suites", JSON.stringify(chosen[name] ?? names)]
      : command;
  };

  const planned: PlannedSensor[] = selected.map(
    ({ name, command, manifest }) => {
      const reason = manifest === undefined ? undefined : broken.get(name);

      return {
        name,
        command: withSuites(name, scoped(command)),
        runsTests: installed.runsTests(command),
        scoped: installed.isScoped(command),
        ...(manifest === undefined ? {} : { manifest }),
        ...(reason === undefined ? {} : { broken: { reason } }),
      };
    },
  );

  return { selected: planned, chosen };
}
