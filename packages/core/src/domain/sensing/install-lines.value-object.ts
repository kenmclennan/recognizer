import { SensorCommand } from "../plugins/sensor-command.value-object.js";
import type { SensorSelection } from "./sensor-selector.domain-service.js";

export interface LocatedInstall {
  readonly describer: { readonly command: readonly string[] } | null;
  readonly install?: string;
}

export class InstallLines {
  private constructor(readonly lines: Readonly<Record<string, string>>) {}

  static of(selection: SensorSelection, located: LocatedInstall): InstallLines {
    const lines: Record<string, string> = {};

    for (const one of selection.selected) {
      const line =
        selection.installed.registered?.[new SensorCommand(one.command).key()]
          ?.install;

      if (line === undefined) {
        continue;
      }

      for (const program of [one.manifest?.[0], one.command[0]]) {
        if (program !== undefined) {
          lines[program] = line;
        }
      }
    }

    const describer = located.describer;

    if (describer !== null && located.install !== undefined) {
      lines[describer.command[0] as string] = located.install;
    }

    return new InstallLines(lines);
  }
}
