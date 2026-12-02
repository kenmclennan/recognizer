import type { PluginKind } from "./plugin-manifest.value-object.js";
import type {
  RegisteredPlugin,
  RegistryEntries,
} from "./registration.value-object.js";

export type RegistrationOutcome =
  | { readonly status: "registered"; readonly path: string }
  | { readonly status: "refused"; readonly reason: string };

export type UnregisterOutcome =
  | { readonly status: "removed"; readonly kind: PluginKind }
  | { readonly status: "homebrew-only"; readonly kind: PluginKind }
  | { readonly status: "not-registered" }
  | { readonly status: "ambiguous"; readonly kinds: PluginKind[] };

export interface PluginRegistrations {
  entries(): RegistryEntries;
  register(entry: RegisteredPlugin): RegistrationOutcome;
  unregister(name: string, kind: PluginKind | undefined): UnregisterOutcome;
}
