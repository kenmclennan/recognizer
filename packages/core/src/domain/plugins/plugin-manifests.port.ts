import type { ManifestRead } from "./plugin-manifest.value-object.js";

export interface PluginManifests {
  readProgram(prefix: readonly string[]): ManifestRead;
  readCommand(words: readonly string[]): ManifestRead;
}
