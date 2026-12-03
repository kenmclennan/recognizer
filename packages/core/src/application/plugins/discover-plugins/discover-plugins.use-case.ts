import type { Discovery } from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";
import {
  type PluginDiscoveryPorts,
  PluginDiscoveryService,
} from "../services/plugin-discovery.service.js";
import type { DiscoverPlugins } from "./discover-plugins.port.js";

export type DiscoverPluginsPorts = PluginDiscoveryPorts;

export class DiscoverPluginsUseCase implements DiscoverPlugins {
  constructor(private readonly ports: DiscoverPluginsPorts) {}

  discover(kinds?: readonly PluginKind[]): Discovery {
    return new PluginDiscoveryService(this.ports).discover(kinds);
  }
}
