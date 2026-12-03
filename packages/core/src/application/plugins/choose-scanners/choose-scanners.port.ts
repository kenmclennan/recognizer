import type { InstalledPlugin } from "../../../domain/plugins/installed-plugin.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ChooseScanners {
  choose(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): ReadonlyMap<string, readonly string[]> | null;
}
