import type { PluginKind } from "../../../domain/plugins/plugin-manifest.value-object.js";

export interface RegisterPluginRequest {
  readonly program: string;
  readonly expected?: {
    readonly kind?: PluginKind;
    readonly name?: string;
  };
}

export type RegisterPluginResult =
  | { readonly status: "failed"; readonly message: string }
  | {
      readonly status: "done";
      readonly warnings: string[];
      readonly line: string;
    };

export interface RegisterPlugin {
  register(request: RegisterPluginRequest): RegisterPluginResult;
}
