import type { ConfigRepository } from "../../domain/config-repository.js";
import { chooseScanner } from "../../domain/plugins/choose-scanner.js";
import type { InstalledPlugin } from "../../domain/plugins/installed-plugin.js";
import type { RepositoryChecks } from "./ports/repository-checks.js";

export type ScannerChoicePorts = {
  config: ConfigRepository;
  repository: Pick<RepositoryChecks, "languages">;
};

function namedScanners(
  config: ConfigRepository,
  root: string,
): Record<string, string> | null {
  try {
    return config.setupDocument(root).present
      ? config.scannerSetup(root).scanners
      : null;
  } catch {
    return null;
  }
}

export function scannerChoices(
  ports: ScannerChoicePorts,
  root: string,
  scanners: readonly InstalledPlugin[],
): ReadonlyMap<string, readonly string[]> | null {
  const named = namedScanners(ports.config, root);

  if (named === null) {
    return null;
  }

  const chosen = new Map<string, string[]>();

  for (const language of ports.repository.languages(root, scanners)) {
    const choice = chooseScanner(language, scanners, named[language]);

    if (choice.ok) {
      chosen.set(choice.scanner.name, [
        ...(chosen.get(choice.scanner.name) ?? []),
        language,
      ]);
    }
  }

  return chosen;
}
