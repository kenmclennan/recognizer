import type { Principle } from "../principles.js";
import type { DocumentParser } from "./document-validators.port.js";
import type { FindingEntry } from "./finding-sentence.value-object.js";
import type { PlaceholderDeclaration } from "./placeholder-set.value-object.js";
import type { ManifestRead } from "./plugin-manifest.value-object.js";
import { PluginManifest } from "./plugin-manifest.value-object.js";
import type { PluginRegistrations } from "./plugin-registrations.port.js";
import type { RegisteredPlugin } from "./registration.value-object.js";
import { SensorCommand } from "./sensor-command.value-object.js";

export interface InstalledMetric {
  readonly name: string;
  readonly label: string;
  readonly title?: string;
  readonly help: string;
  readonly type: "ratio" | "count" | "number" | "boolean";
  readonly granularity: "module" | "member" | "folder";
  readonly bad: "high" | "low";
  readonly cell?: number;
  readonly unlisted?: boolean;
  readonly published?: { readonly value: number; readonly source: string };
}

export interface InstalledSensorEntry {
  readonly name: string;
  readonly display: string;
  readonly description?: string;
  readonly expansion?: string;
  readonly settings_title?: string;
  readonly install?: string;
  readonly runs_tests: boolean;
  readonly suite_keys?: {
    readonly section: unknown;
    readonly keys: unknown[];
  };
  readonly placeholders: Record<string, PlaceholderDeclaration>;
  readonly scoped: boolean;
  readonly planned_work?: { readonly verb: string };
  readonly log_path?: string;
  readonly listed: boolean;
  readonly metrics: InstalledMetric[];
  readonly findings: FindingEntry[];
  readonly settings: unknown[];
  readonly principles?: Principle[];
}

export interface UnreadableSensor {
  readonly name: string;
  readonly reason: string;
}

export interface InstalledRead {
  readonly sensors: InstalledSensorEntry[];
  readonly unreadable: UnreadableSensor[];
  readonly registered?: Record<string, InstalledSensorEntry>;
  readonly registeredUnreadable?: UnreadableSensor[];
}

export type ManifestCommandReader = (command: string[]) => ManifestRead;

export interface RegisteredSensorInput {
  readonly name: string;
  readonly command: string[];
  readonly manifest?: string[];
}

export interface RegisteredRead {
  readonly entries: Record<string, InstalledSensorEntry>;
  readonly unreadable: UnreadableSensor[];
}

export interface SensorInEffect {
  readonly name: string;
  readonly command: string[];
  readonly manifest: string[];
}

export class SensorRegistrations {
  constructor(private readonly plugins: readonly RegisteredPlugin[]) {}

  static of(registrations?: PluginRegistrations): SensorRegistrations {
    return new SensorRegistrations(
      (registrations?.entries().plugins ?? []).filter(
        (entry) => entry.kind === "sensor",
      ),
    );
  }

  inEffect(): SensorInEffect[] {
    return this.plugins
      .map((entry) => ({
        name: entry.name,
        command: [...entry.command],
        manifest: [...entry.manifest],
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  names(): string[] {
    return this.plugins.map((entry) => entry.name).sort();
  }

  manifestOf(name: string): string[] {
    const own = this.plugins.find((entry) => entry.name === name);

    return [...(own as RegisteredPlugin).manifest];
  }
}

export class RegisteredSensors {
  constructor(private readonly registered: readonly RegisteredSensorInput[]) {}

  read(reader: ManifestCommandReader): RegisteredRead {
    const entries: Record<string, InstalledSensorEntry> = {};
    const unreadable: UnreadableSensor[] = [];
    const reads = new Map<string, ManifestRead>();

    for (const sensor of this.registered) {
      if (sensor.manifest === undefined) {
        continue;
      }

      const key = new SensorCommand(sensor.manifest).key();
      const manifest = reads.get(key) ?? reader(sensor.manifest);

      reads.set(key, manifest);

      if (manifest.ok && manifest.manifest.kind === "sensor") {
        const at = new SensorCommand(sensor.command).key();

        if (entries[at] === undefined) {
          entries[at] = new PluginManifest(manifest.manifest).sensorEntry();
        }
      } else {
        unreadable.push({
          name: sensor.name,
          reason: manifest.ok
            ? `${sensor.manifest.join(" ")} manifest is not a sensor`
            : manifest.reason,
        });
      }
    }

    return { entries, unreadable };
  }
}

export class InstalledSensors {
  constructor(readonly read: InstalledRead = { sensors: [], unreadable: [] }) {}

  withRegistered(registered: RegisteredRead): InstalledRead {
    return {
      ...this.read,
      registered: { ...this.read.registered, ...registered.entries },
      registeredUnreadable: [
        ...(this.read.registeredUnreadable ?? []),
        ...registered.unreadable,
      ],
    };
  }

  entryFor(command: readonly string[]): InstalledSensorEntry | undefined {
    return this.read.registered?.[new SensorCommand(command).key()];
  }

  runsTests(command: readonly string[]): boolean {
    return this.entryFor(command)?.runs_tests === true;
  }

  isScoped(command: readonly string[]): boolean {
    return this.entryFor(command)?.scoped === true;
  }

  receivesSuites(name: string): boolean {
    return this.read.sensors.some(
      (entry) => entry.runs_tests && entry.name === name,
    );
  }

  withSuiteSettings(
    command: string[],
    suites: readonly unknown[] | undefined,
    parse: DocumentParser,
  ): string[] {
    if (suites === undefined || !this.runsTests(command)) {
      return command;
    }

    const at = command.indexOf("--settings");
    const text = at === -1 ? undefined : command[at + 1];

    if (text === undefined) {
      return command;
    }

    const read = parse(text);

    if (
      !read.parsed ||
      typeof read.document !== "object" ||
      read.document === null ||
      Array.isArray(read.document)
    ) {
      return command;
    }

    const next = [...command];

    next[at + 1] = JSON.stringify({ ...read.document, tests: suites });

    return next;
  }
}
