import { type Discovery, InstalledPlugin } from "./installed-plugin.entity.js";
import type { ManifestCommandReader } from "./installed-sensors.value-object.js";
import type {
  PluginFacts,
  PluginKind,
} from "./plugin-manifest.value-object.js";
import { KINDS } from "./plugin-program.value-object.js";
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
