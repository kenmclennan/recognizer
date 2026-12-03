import { type InstalledPlugin, ScannerClaims } from "@recognizer/core";

export class JudgedScanners {
  private constructor(
    private readonly languages: readonly string[],
    private readonly installed: readonly InstalledPlugin[],
  ) {}

  static of(
    languages: string | undefined,
    installed: readonly InstalledPlugin[],
  ): JudgedScanners {
    return new JudgedScanners(
      (languages ?? "")
        .split(",")
        .map((language) => language.trim())
        .filter((language) => language !== ""),
      installed,
    );
  }

  scanners(): InstalledPlugin[] {
    const claims = new ScannerClaims(this.installed);
    const judged =
      this.languages.length === 0
        ? this.installed
        : this.installed.filter((scanner) =>
            this.languages.some((language) =>
              claims.claimants(language).includes(scanner),
            ),
          );

    return [...judged].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
  }
}
