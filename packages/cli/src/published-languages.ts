import { installedScanners } from "./adapters/plugins/installed-scanners.js";
import { PublishedLanguagesAdapter } from "./adapters/plugins/published-languages-adapter.js";
import type { Io } from "./cli.js";

export function installedLanguages(io: Io): PublishedLanguagesAdapter {
  return new PublishedLanguagesAdapter(() => installedScanners(io).plugins);
}

export function readableInstalledLanguages(io: Io): PublishedLanguagesAdapter {
  return new PublishedLanguagesAdapter(() => {
    const found = installedScanners(io);

    if (found.unreadable.length > 0) {
      throw new Error(
        `a scanner manifest could not be read: ${found.unreadable[0]?.reason}`,
      );
    }

    return found.plugins;
  });
}
