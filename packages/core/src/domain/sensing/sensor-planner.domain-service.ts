import type { ConfigDocument } from "../configuration/config-document.value-object.js";
import type { InstalledRead } from "../plugins/installed-sensors.value-object.js";
import { InstalledSensors } from "../plugins/installed-sensors.value-object.js";
import { PluginProgram } from "../plugins/plugin-program.value-object.js";
import { SensorCommand } from "../plugins/sensor-command.value-object.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type {
  SensorRequest,
  SensorSelection,
} from "./sensor-selector.domain-service.js";
import type { SensorProgram } from "./sensors.port.js";
import { SuiteSelection } from "./suite-selection.specification.js";

export interface SensorPlanRequest {
  readonly selection: SensorSelection;
  readonly sense: null | "all" | readonly SensorRequest[];
  readonly config: ConfigDocument | null;
  readonly suites: { readonly value: unknown } | undefined;
  readonly modules: string | undefined;
}

export interface PlannedSensor {
  readonly name: string;
  readonly command: readonly string[];
  readonly runsTests: boolean;
  readonly scoped: boolean;
  readonly manifest?: readonly string[];
  readonly broken?: { reason: string };
}

export interface SensorPlan {
  readonly selected: readonly PlannedSensor[];
  readonly chosen: Readonly<Record<string, string[]>>;
}

export class SensorPlanner {
  plan(input: SensorPlanRequest): SensorPlan {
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
      input.suites === undefined
        ? {}
        : SuiteSelection.of(
            input.suites.value,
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

    const { modules } = input;
    const scoped = (command: SensorCommand): SensorCommand =>
      modules !== undefined && installed.isScoped(command.words)
        ? new SensorCommand([...command.list(), "--modules", modules])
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
