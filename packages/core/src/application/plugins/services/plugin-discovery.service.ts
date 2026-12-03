import type { Discovery } from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";

export type PluginDiscoveryPorts = Pick<
  PluginPorts,
  "manifests" | "validators" | "registrations"
>;

export class PluginDiscoveryService {
  constructor(private readonly ports: PluginDiscoveryPorts) {}

  discover(kinds?: readonly PluginKind[]): Discovery {
    return new RegisteredPluginSet(
      this.ports.registrations.entries().plugins,
    ).discover(
      (words) => this.ports.manifests.readCommand(words),
      this.ports.validators.facts,
      kinds,
    );
  }
}
