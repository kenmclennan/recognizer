import type { Discovery } from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginRegistrations } from "../../../domain/plugins/plugin-registrations.port.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import {
  type ManifestReaderPorts,
  ManifestReaderService,
} from "../../services/manifest-reader.service.js";

export interface PluginDiscoveryPorts extends ManifestReaderPorts {
  readonly registrations: PluginRegistrations;
}

export class PluginDiscoveryService {
  constructor(private readonly ports: PluginDiscoveryPorts) {}

  discover(kinds?: readonly PluginKind[]): Discovery {
    const reader = new ManifestReaderService(this.ports);

    return new RegisteredPluginSet(
      this.ports.registrations.entries().plugins,
    ).discover(
      (words) => reader.readCommand(words),
      this.ports.validators.facts,
      kinds,
    );
  }
}
