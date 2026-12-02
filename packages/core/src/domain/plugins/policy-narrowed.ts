import type { InstalledPlugin } from "./installed-plugin.js";

export function policyNarrowedSensors(
  plugins: readonly InstalledPlugin[],
): string[] {
  return plugins
    .filter(
      (plugin) =>
        plugin.kind === "sensor" && plugin.manifest.narrowed_by_policy === true,
    )
    .map((plugin) => plugin.name)
    .sort();
}
