import { type InstalledPlugin, ScannerClaims } from "@recognizer/core";

export class JudgedScanners {
  private constructor(
    private readonly languages: readonly string[],
    private readonly chosen: ReadonlyMap<string, string>,
    private readonly installed: readonly InstalledPlugin[],
  ) {}

  static of(
    languages: string | undefined,
    scanners: string | undefined,
    installed: readonly InstalledPlugin[],
  ): JudgedScanners {
    return new JudgedScanners(
      JudgedScanners.items(languages),
      new Map(
        JudgedScanners.items(scanners).flatMap((pair) => {
          const at = pair.indexOf("=");

          return at <= 0 || at === pair.length - 1
            ? []
            : [[pair.slice(0, at).trim(), pair.slice(at + 1).trim()] as const];
        }),
      ),
      installed,
    );
  }

  private static items(text: string | undefined): string[] {
    return (text ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
  }

  scanners(): InstalledPlugin[] {
    const claims = new ScannerClaims(this.installed);
    const judged =
      this.languages.length === 0
        ? this.installed
        : this.installed.filter((scanner) =>
            this.languages.some((language) =>
              this.judgedFor(claims, language).includes(scanner),
            ),
          );

    return [...judged].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
  }

  private judgedFor(
    claims: ScannerClaims<InstalledPlugin>,
    language: string,
  ): InstalledPlugin[] {
    const named = this.chosen.get(language);
    const claimants = claims.claimants(language);

    return named === undefined
      ? claimants
      : claimants.filter((scanner) => scanner.name === named);
  }
}
