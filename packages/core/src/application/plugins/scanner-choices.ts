import type { ConfigRepository } from "../../domain/configuration/config.repository.js";
import {
  type ClaimingScanner,
  chooseScanner,
  type ScannerChoice,
} from "../../domain/plugins/choose-scanner.js";
import type { InstalledPlugin } from "../../domain/plugins/installed-plugin.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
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
    const at = RepositoryRoot.of(root);

    return config.setupDocument(at).present
      ? config.scannerSetup(at).scanners
      : null;
  } catch {
    return null;
  }
}

export function languageChoices<S extends ClaimingScanner>(
  languages: readonly string[],
  scanners: readonly S[],
  named: Record<string, string>,
): ReadonlyMap<string, ScannerChoice<S>> {
  return new Map(
    languages.map((language) => [
      language,
      chooseScanner(language, scanners, named[language]),
    ]),
  );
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

  const choices = languageChoices(
    ports.repository.languages(root, scanners),
    scanners,
    named,
  );

  for (const [language, choice] of choices) {
    if (choice.ok) {
      chosen.set(choice.scanner.name, [
        ...(chosen.get(choice.scanner.name) ?? []),
        language,
      ]);
    }
  }

  return chosen;
}
