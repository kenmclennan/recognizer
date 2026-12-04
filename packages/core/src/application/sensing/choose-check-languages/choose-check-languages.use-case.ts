import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import type { ScannerQueries } from "../../../domain/scanning/scanners.port.js";
import { CheckLanguages } from "../../../domain/sensing/check-languages.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanLock } from "../../../domain/shared/scan-lock.port.js";
import type { ChooseCheckLanguages } from "./choose-check-languages.port.js";

export interface ChooseCheckLanguagesPorts {
  readonly lock: Pick<ScanLock, "detectedLanguages">;
  readonly config: Pick<ConfigRepository, "scannerSetup">;
  readonly scanners: Pick<
    ScannerQueries,
    "installedReads" | "pluginFacts" | "detect"
  >;
}

export class ChooseCheckLanguagesUseCase implements ChooseCheckLanguages {
  constructor(private readonly ports: ChooseCheckLanguagesPorts) {}

  choose(root: RepositoryRoot, detected?: readonly string[]): CheckLanguages {
    return CheckLanguages.of(
      detected ?? this.ports.lock.detectedLanguages(root) ?? this.detect(root),
      this.ports.config.scannerSetup(root).scanners,
    );
  }

  private detect(root: RepositoryRoot): string[] {
    const reads = this.ports.scanners.installedReads();
    const { plugins } = new RegisteredPluginSet(reads.registered).discover(
      reads.reader(),
      this.ports.scanners.pluginFacts(),
      ["scanner"],
    );

    return this.ports.scanners.detect(root, plugins);
  }
}
