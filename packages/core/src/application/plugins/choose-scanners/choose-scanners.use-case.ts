import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { InstalledPlugin } from "../../../domain/plugins/installed-plugin.entity.js";
import type { RepositoryChecks } from "../../../domain/plugins/repository-checks.port.js";
import { ScannerClaims } from "../../../domain/plugins/scanner-claims.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ChooseScanners } from "./choose-scanners.port.js";

export interface ChooseScannersPorts {
  readonly config: ConfigRepository;
  readonly repository: Pick<RepositoryChecks, "languages">;
}

export class ChooseScannersUseCase implements ChooseScanners {
  constructor(private readonly ports: ChooseScannersPorts) {}

  choose(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): ReadonlyMap<string, readonly string[]> | null {
    const named = this.namedScanners(root);

    if (named === null) {
      return null;
    }

    const chosen = new Map<string, string[]>();
    const choices = new ScannerClaims(scanners).choices(
      this.ports.repository.languages(root, scanners),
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

  private namedScanners(root: RepositoryRoot): Record<string, string> | null {
    try {
      return this.ports.config.setupDocument(root).present
        ? this.ports.config.scannerSetup(root).scanners
        : null;
    } catch {
      return null;
    }
  }
}
