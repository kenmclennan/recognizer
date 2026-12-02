import type { Discovery } from "../../../domain/plugins/installed-plugin.entity.js";
import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";

export interface DiscoverPlugins {
  discover(kinds?: readonly PluginKind[]): Discovery;
}
