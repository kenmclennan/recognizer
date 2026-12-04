import { PublishedLanguagesAdapter } from "./adapters/plugins/published-languages-adapter.js";
import type { Io } from "./cli.js";
import { CompositionRoot } from "./composition-root.js";

export function installedLanguages(io: Io): PublishedLanguagesAdapter {
  return new PublishedLanguagesAdapter(
    () => new CompositionRoot().discoverScanners(io).discover().scanners,
  );
}

export function readableInstalledLanguages(io: Io): PublishedLanguagesAdapter {
  return new PublishedLanguagesAdapter(() => {
    const found = new CompositionRoot().discoverScanners(io).discover();

    if (found.unreadable.length > 0) {
      throw new Error(
        `a scanner manifest could not be read: ${found.unreadable[0]?.reason}`,
      );
    }

    return found.scanners;
  });
}
