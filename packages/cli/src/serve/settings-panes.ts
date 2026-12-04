import {
  CoreKeys,
  DiscoverPluginsUseCase,
  KeySchemas,
  type PaneDescriber,
  RegisteredPluginSet,
  SettingsPanes,
} from "@recognizer/core";
import { KeyOwnersAdapter } from "../adapters/plugins/key-owners-adapter.js";
import type { Io } from "../cli.js";
import { manifestPorts } from "../manifest-ports.js";

export function settingsPanesReply(io: Io): unknown {
  try {
    const ports = manifestPorts(io);
    const installed = new RegisteredPluginSet(
      ports.registrations.entries().plugins,
    ).installedSensors((words) => ports.manifests.readCommand(words));
    const describers: PaneDescriber[] = new DiscoverPluginsUseCase(ports)
      .discover(["describer"])
      .plugins.map((plugin) => ({
        name: plugin.name,
        display: plugin.manifest.display,
        ...(plugin.manifest.settings_title === undefined
          ? {}
          : { settings_title: plugin.manifest.settings_title }),
        settings: plugin.manifest.settings,
      }));
    const owners = new KeyOwnersAdapter(io).schemas();
    const published = KeySchemas.of([
      new CoreKeys().schema(),
      owners.schema,
    ]).publish("config");

    return {
      status: "ok",
      panes: SettingsPanes.of({
        sensors: installed.sensors,
        describers,
        published,
      }).panes(),
    };
  } catch (error) {
    return { status: "unavailable", reason: (error as Error).message };
  }
}
