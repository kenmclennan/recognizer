import {
  type InstalledRead,
  type InstalledSensorEntry,
  PluginProgram,
  type PluginRegistrations,
  type RegisteredRead,
  type RegisteredSensorInput,
  type SensorCatalog,
  SensorCommand,
  type SensorInEffect,
  SensorRegistrations,
} from "../../src/index.js";
import type { FakeSensors } from "./fake-sensors.js";

export class FakeSensorCatalog implements SensorCatalog {
  readonly reads: (readonly string[] | undefined)[] = [];
  failReads = false;
  readonly unreadable: string[] = [];
  readonly registeredReads: (readonly string[])[] = [];
  named: string[] = [];
  readonly pathRunsTests = new Map<string, boolean>();

  constructor(
    private readonly sensors: FakeSensors,
    private readonly registrations?: PluginRegistrations,
  ) {}

  sensorsInEffect(): SensorInEffect[] {
    if (this.failReads) {
      throw new Error("the plugin listing failed");
    }

    const world = [...this.sensors.installed.values()].map((sensor) => ({
      name: sensor.name,
      command: sensor.runCommand ?? [
        new PluginProgram("sensor", sensor.name).text(),
      ],
      manifest: sensor.manifestCommand ?? [
        new PluginProgram("sensor", sensor.name).text(),
        "manifest",
      ],
    }));
    const seeded = [
      ...(this.registrations === undefined
        ? []
        : SensorRegistrations.of(this.registrations).inEffect()),
      ...this.named.map((name) => ({
        name,
        command: [name],
        manifest: [name, "manifest"],
      })),
    ];

    return [
      ...world,
      ...seeded.filter((one) => !world.some((have) => have.name === one.name)),
    ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  installedNames(): string[] {
    if (this.failReads) {
      throw new Error("the plugin listing failed");
    }

    return [
      ...new Set([
        ...this.sensors.installed.keys(),
        ...(this.registrations === undefined
          ? []
          : SensorRegistrations.of(this.registrations).names()),
      ]),
    ].sort();
  }

  unreadableFolders(): string[] {
    return [...this.unreadable];
  }

  readInstalled(names?: readonly string[]): InstalledRead {
    if (this.failReads) {
      throw new Error("the plugin listing failed");
    }

    this.reads.push(names);

    const chosen = [...this.sensors.installed.values()]
      .filter((sensor) => names === undefined || names.includes(sensor.name))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const entries: InstalledSensorEntry[] = chosen
      .filter((sensor) => sensor.unreadable === undefined)
      .map((sensor) => ({
        name: sensor.name,
        display: sensor.display ?? sensor.name,
        ...(sensor.install === undefined ? {} : { install: sensor.install }),
        runs_tests: this.pathRunsTests.get(sensor.name) ?? sensor.runsTests,
        scoped: sensor.scoped ?? false,
        listed: sensor.listed ?? true,
        placeholders: {},
        metrics: [],
        findings: sensor.findings ?? [],
        settings: sensor.settings ?? [],
      }));
    const unreadable = chosen.flatMap((sensor) =>
      sensor.unreadable === undefined
        ? []
        : [{ name: sensor.name, reason: sensor.unreadable }],
    );

    return { sensors: entries, unreadable };
  }

  readRegistered(sensors: readonly RegisteredSensorInput[]): RegisteredRead {
    const result: RegisteredRead = { entries: {}, unreadable: [] };
    const seen = new Set<string>();

    for (const one of sensors) {
      if (one.manifest === undefined) {
        continue;
      }

      const key = new SensorCommand(one.manifest).key();

      if (!seen.has(key)) {
        seen.add(key);
        this.registeredReads.push(one.manifest);
      }

      const invented = [...this.sensors.installed.values()].find(
        (sensor) =>
          new SensorCommand(
            sensor.manifestCommand ?? [
              new PluginProgram("sensor", sensor.name).text(),
              "manifest",
            ],
          ).key() === key,
      );

      if (invented === undefined) {
        result.unreadable.push({
          name: one.name,
          reason: `${one.manifest.join(" ")} could not be started`,
        });
      } else if (invented.unreadable !== undefined) {
        result.unreadable.push({ name: one.name, reason: invented.unreadable });
      } else if (
        result.entries[new SensorCommand(one.command).key()] === undefined
      ) {
        result.entries[new SensorCommand(one.command).key()] = {
          name: invented.name,
          display: invented.display ?? invented.name,
          ...(invented.install === undefined
            ? {}
            : { install: invented.install }),
          runs_tests: invented.runsTests,
          scoped: invented.scoped ?? false,
          listed: invented.listed ?? true,
          placeholders: {},
          metrics: [],
          findings: invented.findings ?? [],
          settings: [],
        } satisfies InstalledSensorEntry;
      }
    }

    return result;
  }
}
