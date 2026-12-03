import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";

export interface UnregisterPluginRequest {
  readonly name: string;
  readonly kind: PluginKind | undefined;
}

export interface UnregisterPluginResult {
  readonly status: "done" | "failed";
  readonly message: string;
}

export interface UnregisterPlugin {
  unregister(request: UnregisterPluginRequest): UnregisterPluginResult;
}
