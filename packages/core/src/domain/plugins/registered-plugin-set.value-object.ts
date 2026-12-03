import { type Discovery, InstalledPlugin } from "./installed-plugin.entity.js";
import type {
  InstalledRead,
  InstalledSensorEntry,
  ManifestCommandReader,
  UnreadableSensor,
} from "./installed-sensors.value-object.js";
import { Plugin } from "./plugin.entity.js";
import type {
  PluginFacts,
  PluginKind,
} from "./plugin-manifest.value-object.js";
import { PluginOrder } from "./plugin-order.value-object.js";
import { KINDS, PluginProgram } from "./plugin-program.value-object.js";
import { PluginProtocol } from "./plugin-protocol.value-object.js";
import type { RegisteredPlugin } from "./registration.value-object.js";
import { ScanSchemaVersion } from "./scan-schema-version.value-object.js";

export class RegisteredPluginSet {
  constructor(private readonly entries: readonly RegisteredPlugin[]) {}

  discover(
    read: ManifestCommandReader,
    facts: PluginFacts,
    kinds: readonly PluginKind[] = KINDS,
  ): Discovery {
    const result: Discovery = { plugins: [], unreadable: [] };

    for (const kind of kinds) {
      this.discoverKind(kind, read, facts, result);
    }

    return result;
  }

  installedSensors(
    read: ManifestCommandReader,
    names?: readonly string[],
  ): InstalledRead {
    const sensors: InstalledSensorEntry[] = [];
    const unreadable: UnreadableSensor[] = [];

    for (const name of this.sensorNames(names)) {
      const own = this.entries.find(
        (entry) => entry.kind === "sensor" && entry.name === name,
      ) as RegisteredPlugin;
      const manifest = read([...own.manifest]);

      if (manifest.ok && manifest.manifest.kind === "sensor") {
        sensors.push(new Plugin(manifest.manifest).sensorEntry());
      } else {
        unreadable.push({
          name,
          reason: manifest.ok
            ? `${new PluginProgram("sensor", name).text()} manifest is not a sensor`
            : manifest.reason,
        });
      }
    }

    return { sensors: new PluginOrder(sensors).sorted(), unreadable };
  }

  private sensorNames(names: readonly string[] | undefined): string[] {
    const present = this.entries
      .filter((entry) => entry.kind === "sensor")
      .map((entry) => entry.name)
      .sort();

    return present.filter(
      (name) => names === undefined || names.includes(name),
    );
  }

  private discoverKind(
    kind: PluginKind,
    read: ManifestCommandReader,
    facts: PluginFacts,
    result: Discovery,
  ): void {
    for (const entry of this.entries.filter((one) => one.kind === kind)) {
      const command = entry.command.join(" ");
      const declared = read(entry.manifest);

      if (!declared.ok) {
        result.unreadable.push({ command, reason: declared.reason });
      } else if (declared.manifest.kind !== kind) {
        result.unreadable.push({
          command,
          reason: `${command} manifest kind is ${declared.manifest.kind}, not ${kind}`,
        });
      } else if (declared.manifest.name !== entry.name) {
        result.unreadable.push({
          command,
          reason: `${command} manifest name is ${declared.manifest.name}, not ${entry.name}`,
        });
      } else {
        result.plugins.push(
          new InstalledPlugin({
            kind,
            name: entry.name,
            command,
            manifest: declared.manifest,
            judgement: new PluginProtocol(facts.protocol).judge(
              declared.manifest.protocol,
            ),
            schema:
              kind === "scanner"
                ? ScanSchemaVersion.of(facts).judgeDeclared(
                    declared.manifest.scan_schema_version,
                  )
                : "undeclared",
          }),
        );
      }
    }
  }
}
