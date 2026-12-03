import type { Discovery } from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import type { DiscoverPlugins } from "./discover-plugins.port.js";

export type DiscoverPluginsPorts = Pick<
  PluginPorts,
  "manifests" | "validators" | "registrations"
>;

export class DiscoverPluginsUseCase implements DiscoverPlugins {
  constructor(private readonly ports: DiscoverPluginsPorts) {}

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
