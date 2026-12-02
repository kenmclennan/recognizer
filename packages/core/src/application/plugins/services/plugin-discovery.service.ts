import {
  type Discovery,
  InstalledPlugin,
} from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";
import { KINDS } from "../../../domain/plugins/plugin-program.value-object.js";
import { PluginProtocol } from "../../../domain/plugins/plugin-protocol.value-object.js";
import type { PluginRegistrations } from "../../../domain/plugins/plugin-registrations.port.js";
import type { RegisteredPlugin } from "../../../domain/plugins/registration.value-object.js";
import { ScanSchemaVersion } from "../../../domain/plugins/scan-schema-version.value-object.js";
import {
  type ManifestReaderPorts,
  ManifestReaderService,
} from "../../services/manifest-reader.service.js";

export interface PluginDiscoveryPorts extends ManifestReaderPorts {
  readonly registrations?: PluginRegistrations;
}

export class PluginDiscoveryService {
  constructor(private readonly ports: PluginDiscoveryPorts) {}

  discover(kinds: readonly PluginKind[] = KINDS): Discovery {
    const result: Discovery = { plugins: [], unreadable: [] };

    for (const kind of kinds) {
      this.discoverRegistered(kind, this.registeredOfKind(kind), result);
    }

    return result;
  }

  private registeredOfKind(kind: PluginKind): RegisteredPlugin[] {
    return (this.ports.registrations?.entries().plugins ?? []).filter(
      (entry) => entry.kind === kind,
    );
  }

  private discoverRegistered(
    kind: PluginKind,
    registered: readonly RegisteredPlugin[],
    result: Discovery,
  ): void {
    const { facts } = this.ports.validators;
    const reader = new ManifestReaderService(this.ports);

    for (const entry of registered) {
      const command = entry.command.join(" ");
      const read = reader.readCommand(entry.manifest);

      if (!read.ok) {
        result.unreadable.push({ command, reason: read.reason });
      } else if (read.manifest.kind !== kind) {
        result.unreadable.push({
          command,
          reason: `${command} manifest kind is ${read.manifest.kind}, not ${kind}`,
        });
      } else if (read.manifest.name !== entry.name) {
        result.unreadable.push({
          command,
          reason: `${command} manifest name is ${read.manifest.name}, not ${entry.name}`,
        });
      } else {
        result.plugins.push(
          new InstalledPlugin({
            kind,
            name: entry.name,
            command,
            manifest: read.manifest,
            judgement: new PluginProtocol(facts.protocol).judge(
              read.manifest.protocol,
            ),
            schema:
              kind === "scanner"
                ? ScanSchemaVersion.of(facts).judgeDeclared(
                    read.manifest.scan_schema_version,
                  )
                : "undeclared",
          }),
        );
      }
    }
  }
}
