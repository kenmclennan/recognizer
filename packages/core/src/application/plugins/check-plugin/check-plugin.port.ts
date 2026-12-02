import type {
  PluginCheckOptions,
  PluginCheckReport,
} from "../../../domain/plugins/plugin-check.value-object.js";

export interface CheckPlugin {
  check(
    command: string,
    current?: number,
    options?: PluginCheckOptions,
  ): Promise<PluginCheckReport>;
}
